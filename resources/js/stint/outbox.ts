import { ApiError } from './api';
import type { Stint, StintPatch } from './types';

// Changes wait here until the server has them: in localStorage, per user, sent strictly in
// the order they were made. The stored list is the truth; every tab reads it again before
// it acts, and one tab sends at a time.

export type Change =
    | { do: 'start'; stint: Stint }
    | { do: 'stop'; id: string; ended_at: string }
    | {
          do: 'update';
          id: string;
          patch: StintPatch & {
              /** With `ended_at: null`: only if it still ended then (SPEC rule 3). */
              reopen_if_ended_at?: string;
          };
          /** Set when it's reopened: one from before today isn't in the state any more. */
          before?: Stint;
      }
    | { do: 'remove'; stint: Stint }
    /** Also Undo, then with the same id as before. */
    | { do: 'add'; stint: Stint };

export type Queued = {
    /** Unique for this change, not for the stint. */
    key: string;
    /** The tab that made it. */
    tab: string;
    change: Change;
};

/** "saved": the server has it. "waiting": no connection, it will be sent later. */
export type Outcome = 'saved' | 'waiting';

export type KeyValue = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Runs `work` while no other tab runs anything under the same name. */
export type Lock = (name: string, work: () => Promise<void>) => Promise<void>;

export type OutboxDeps<Answer> = {
    storage: KeyValue | null;
    lock: Lock;
    newKey: () => string;
    send: (change: Change) => Promise<Answer>;
    /** False when another account has signed in since: nothing may be sent then. */
    maySend: (user: number) => boolean;
    /** The list got longer or shorter. */
    onChange: () => void;
    /** Called before the change leaves the list, so the screen never misses it in between. */
    onSaved: (queued: Queued, answer: Answer) => void;
    /** A change that still waits, after an earlier one got this answer. */
    adjust: (waiting: Change, answer: Answer) => Change;
    /** The server said no and the change is gone. `told` is true when a caller gets the error. */
    onRefused: (queued: Queued, error: ApiError, told: boolean) => void;
    /** Everything that waited has been sent. */
    onEmptied: () => void;
};

export type Outbox = {
    /** Switch to this user's list. */
    open: (user: number) => void;
    list: () => readonly Queued[];
    /** Read the stored list again: another tab changed it. */
    reload: () => void;
    /** Rejects with the ApiError when the server refuses the change. */
    push: (change: Change) => Promise<Outcome>;
    /** Send what waits. Resolves when the list is empty or the server can't be reached. */
    drain: () => Promise<void>;
    /** Another tab sent (or lost) a change made here. */
    resolveElsewhere: (key: string, error: ApiError | null) => boolean;
};

const FIRST_RETRY = 2_000;
const SLOWEST_RETRY = 60_000;
const WORD_FROM_TAB = 1_000;

export const stintIdOf = (change: Change): string =>
    'stint' in change ? change.stint.id : change.id;

export function createOutbox<Answer>(deps: OutboxDeps<Answer>): Outbox {
    const tab = deps.newKey();
    const callers = new Map<
        string,
        { resolve: (o: Outcome) => void; reject: (e: ApiError) => void }
    >();

    let user: number | null = null;
    let queue: Queued[] = [];
    // Private windows and full disks: then the list lives in this tab only.
    let storage = deps.storage;

    let draining: Promise<void> | null = null;
    let drainAgain = false;
    let failures = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const storageKey = (of: number): string => `stint:outbox:${of}`;

    function read(of: number): Queued[] {
        if (storage === null) {
            return of === user ? queue : [];
        }

        try {
            const stored: unknown = JSON.parse(
                storage.getItem(storageKey(of)) ?? '[]',
            );

            return Array.isArray(stored) ? (stored as Queued[]) : [];
        } catch {
            return [];
        }
    }

    function write(of: number, next: Queued[]): void {
        try {
            if (next.length === 0) {
                storage?.removeItem(storageKey(of));
            } else {
                storage?.setItem(storageKey(of), JSON.stringify(next));
            }
        } catch {
            storage = null;
        }

        if (of === user) {
            queue = next;
            deps.onChange();
        }
    }

    const settle = (key: string, outcome: Outcome): void => {
        callers.get(key)?.resolve(outcome);
        callers.delete(key);
    };

    function reload(): void {
        if (user !== null) {
            queue = read(user);
            deps.onChange();
        }
    }

    function resolveElsewhere(key: string, error: ApiError | null): boolean {
        const caller = callers.get(key);
        callers.delete(key);

        if (error) {
            caller?.reject(error);
        } else {
            caller?.resolve('saved');
        }

        return caller !== undefined;
    }

    /** What's left once a refused change is gone. */
    function without(list: Queued[], refused: Queued): Queued[] {
        const at = list.findIndex((q) => q.key === refused.key);
        const rest = list.filter((q) => q.key !== refused.key);

        if (refused.change.do !== 'start' && refused.change.do !== 'add') {
            return rest;
        }

        // The stint was never made, so what was done to it afterwards can't work either.
        const id = stintIdOf(refused.change);
        let gone = true;

        return rest.filter((q, i) => {
            if (i < at || stintIdOf(q.change) !== id) {
                return true;
            }

            gone &&= q.change.do !== 'add' && q.change.do !== 'start';

            if (gone) {
                settle(q.key, 'saved');
            }

            return !gone;
        });
    }

    function tryLater(): void {
        failures += 1;
        clearTimeout(retry);
        retry = setTimeout(
            () => void drain(),
            Math.min(SLOWEST_RETRY, FIRST_RETRY * 2 ** (failures - 1)),
        );
    }

    async function sendAll(of: number): Promise<void> {
        let sent = false;

        while (deps.maySend(of)) {
            const next = read(of)[0];

            if (next === undefined) {
                failures = 0;
                clearTimeout(retry);

                if (sent && of === user) {
                    deps.onEmptied();
                }

                return;
            }

            let answer: Answer;

            try {
                answer = await deps.send(next.change);
            } catch (error) {
                const kind = error instanceof ApiError ? error.kind : null;

                if (error instanceof ApiError && kind === 'refused') {
                    sent = true;
                    write(of, without(read(of), next));
                    const told = resolveElsewhere(next.key, error);

                    if (of === user) {
                        deps.onRefused(next, error, told);
                    }

                    continue;
                }

                // Signed out: the page that opens after signing in again sends the rest.
                if (kind !== 'signed-out') {
                    tryLater();
                }

                return;
            }

            failures = 0;
            sent = true;

            if (of === user) {
                deps.onSaved(next, answer);
            }

            write(
                of,
                read(of)
                    .filter((q) => q.key !== next.key)
                    .map((q) => ({
                        ...q,
                        change: deps.adjust(q.change, answer),
                    })),
            );
            settle(next.key, 'saved');
        }
    }

    function drain(): Promise<void> {
        if (draining) {
            drainAgain = true;

            return draining;
        }

        if (user === null) {
            return Promise.resolve();
        }

        const of = user;
        clearTimeout(retry);
        reload();

        if (queue.length === 0) {
            failures = 0;

            return Promise.resolve();
        }

        draining = deps
            .lock(storageKey(of), () => sendAll(of))
            .catch(tryLater)
            .then(() => {
                draining = null;
                const left = new Set(read(of).map((q) => q.key));

                for (const key of callers.keys()) {
                    if (left.has(key)) {
                        settle(key, 'waiting');
                    } else {
                        // Another tab sent it. Its message may be a refusal, so wait for that.
                        setTimeout(() => settle(key, 'saved'), WORD_FROM_TAB);
                    }
                }

                // Something was added while the last request was ending.
                if (drainAgain && failures === 0) {
                    drainAgain = false;

                    return drain();
                }

                drainAgain = false;
            });

        return draining;
    }

    return {
        open(next) {
            if (next === user) {
                return;
            }

            user = next;
            queue = [];
            failures = 0;
            clearTimeout(retry);
            reload();
        },
        list: () => queue,
        reload,
        push(change) {
            if (user === null) {
                return Promise.reject(
                    new ApiError('signed-out', 'You are signed out.'),
                );
            }

            const queued: Queued = { key: deps.newKey(), tab, change };
            const result = new Promise<Outcome>((resolve, reject) => {
                callers.set(queued.key, { resolve, reject });
            });
            write(user, [...read(user), queued]);
            void drain();

            return result;
        },
        drain,
        resolveElsewhere,
    };
}

/**
 * navigator.locks needs https. Without it, a note in localStorage says which tab is sending;
 * it runs out by itself when that tab is closed.
 */
export function createLock(
    locks: Pick<LockManager, 'request'> | undefined,
    storage: KeyValue | null,
    me: string,
    now: () => number = Date.now,
): Lock {
    if (locks) {
        return async (name, work) => {
            await locks.request(name, work);
        };
    }

    if (storage === null) {
        return (_name, work) => work();
    }

    const LEASE = 30_000;
    const pause = (ms: number) =>
        new Promise<void>((resolve) => setTimeout(resolve, ms));

    return async (name, work) => {
        const key = `${name}:lock`;
        const holder = (): string | null => {
            const [tab, until] = (storage.getItem(key) ?? '').split('|');

            return tab && Number(until) > now() ? tab : null;
        };
        const claim = (): void =>
            storage.setItem(key, `${me}|${now() + LEASE}`);

        for (;;) {
            if (holder() === null) {
                claim();
                // Two tabs can claim at the same moment; the last one written wins.
                await pause(30);

                if (holder() === me) {
                    break;
                }
            }

            await pause(200);
        }

        const renewing = setInterval(claim, LEASE / 3);

        try {
            await work();
        } finally {
            clearInterval(renewing);

            if (holder() === me) {
                storage.removeItem(key);
            }
        }
    };
}
