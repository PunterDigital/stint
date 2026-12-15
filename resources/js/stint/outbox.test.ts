import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vite-plus/test';
import { ApiError } from './api';
import { createLock, createOutbox } from './outbox';
import type { Change, KeyValue, Lock, Queued } from './outbox';
import type { Stint } from './types';

export class MemoryStorage implements KeyValue {
    items = new Map<string, string>();
    getItem = (key: string) => this.items.get(key) ?? null;
    setItem = (key: string, value: string) => void this.items.set(key, value);
    removeItem = (key: string) => void this.items.delete(key);
}

const stint = (id: string): Stint => ({
    id,
    title: id,
    tags: [],
    started_at: '2026-12-15T09:00:00Z',
    ended_at: null,
    planned_minutes: null,
    source: 'web',
});
const start = (id: string): Change => ({ do: 'start', stint: stint(id) });
const stop = (id: string): Change => ({
    do: 'stop',
    id,
    ended_at: '2026-12-15T10:00:00Z',
});
const name = (change: Change): string =>
    `${change.do} ${'stint' in change ? change.stint.id : change.id}`;

const offline = () => new ApiError('offline', 'offline');
const refused = () => new ApiError('refused', 'no', 422);

let keys = 0;

function setup(storage: KeyValue | null, lock: Lock = (_name, work) => work()) {
    const sent: string[] = [];
    const saved: string[] = [];
    const lost: { name: string; told: boolean }[] = [];
    const emptied = vi.fn<() => void>();
    const state = {
        maySend: true,
        answer: (_change: Change): Promise<string> => Promise.resolve('ok'),
    };
    const outbox = createOutbox<string>({
        storage,
        lock,
        newKey: () => `k${++keys}`,
        send: (change) => {
            sent.push(name(change));

            return state.answer(change);
        },
        maySend: () => state.maySend,
        onChange: () => undefined,
        onSaved: (queued: Queued) => {
            // Still listed, or the screen would lose it for a moment.
            expect(outbox.list()[0].key).toBe(queued.key);
            saved.push(name(queued.change));
        },
        adjust: (waiting) => waiting,
        onRefused: (queued, _error, told) =>
            lost.push({ name: name(queued.change), told }),
        onEmptied: emptied,
    });
    const waiting = () => outbox.list().map((q) => name(q.change));

    return { outbox, sent, saved, lost, emptied, state, waiting };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const settle = () => vi.advanceTimersByTimeAsync(0);

describe('sending', () => {
    it('goes one by one, in order', async () => {
        const t = setup(new MemoryStorage());
        const answers: (() => void)[] = [];
        t.state.answer = () =>
            new Promise((resolve) => answers.push(() => resolve('ok')));
        t.outbox.open(1);
        void t.outbox.push(start('a'));
        void t.outbox.push(stop('a'));
        void t.outbox.push(start('b'));
        await settle();

        expect(t.sent).toEqual(['start a']);

        for (let i = 0; i < 3; i++) {
            answers[i]();
            await settle();
        }

        expect(t.saved).toEqual(['start a', 'stop a', 'start b']);
        expect(t.waiting()).toEqual([]);
        expect(t.emptied).toHaveBeenCalledOnce();
    });

    it('picks up a change made while the last request was ending', async () => {
        const t = setup(new MemoryStorage());
        t.outbox.open(1);
        const first = t.outbox.push(start('a'));
        await first.then(() => t.outbox.push(stop('a')));

        expect(t.sent).toEqual(['start a', 'stop a']);
    });

    it('keeps everything after a failure and goes on from there later', async () => {
        const t = setup(new MemoryStorage());
        let online = true;
        t.state.answer = (change) => {
            if (!online) {
                return Promise.reject(offline());
            }

            online = name(change) !== 'start a';

            return Promise.resolve('ok');
        };
        t.outbox.open(1);
        const outcomes = Promise.all([
            t.outbox.push(start('a')),
            t.outbox.push(stop('a')),
            t.outbox.push(start('b')),
        ]);
        await settle();

        expect(await outcomes).toEqual(['saved', 'waiting', 'waiting']);
        expect(t.waiting()).toEqual(['stop a', 'start b']);

        online = true;
        await vi.advanceTimersByTimeAsync(2_000);

        expect(t.saved).toEqual(['start a', 'stop a', 'start b']);
        expect(t.waiting()).toEqual([]);
    });

    it('waits longer after each failure, at most a minute', async () => {
        const t = setup(new MemoryStorage());
        t.state.answer = () => Promise.reject(offline());
        t.outbox.open(1);
        void t.outbox.push(start('a'));
        await vi.advanceTimersByTimeAsync(2_000 + 4_000 + 8_000);

        expect(t.sent).toHaveLength(4);

        await vi.advanceTimersByTimeAsync(10 * 60_000);

        expect(t.sent.length).toBeGreaterThan(11);
        expect(t.sent.length).toBeLessThan(17);
    });

    it('resumes after the tab was closed half way', async () => {
        const storage = new MemoryStorage();
        const closed = setup(storage);
        closed.state.answer = (change) =>
            name(change) === 'start a'
                ? Promise.resolve('ok')
                : new Promise(() => undefined);
        closed.outbox.open(1);
        void closed.outbox.push(start('a'));
        void closed.outbox.push(stop('a'));
        void closed.outbox.push(start('b'));
        await settle();

        // The answer to "stop a" never came, so it's sent again.
        const reopened = setup(storage);
        reopened.outbox.open(1);

        expect(reopened.waiting()).toEqual(['stop a', 'start b']);

        await reopened.outbox.drain();

        expect(reopened.sent).toEqual(['stop a', 'start b']);
        expect(storage.items.size).toBe(0);
    });

    it('stops when signed out, and loses nothing', async () => {
        const t = setup(new MemoryStorage());
        t.state.answer = () =>
            Promise.reject(new ApiError('signed-out', 'x', 401));
        t.outbox.open(1);

        expect(await t.outbox.push(start('a'))).toBe('waiting');

        await vi.advanceTimersByTimeAsync(600_000);

        expect(t.sent).toEqual(['start a']);
        expect(t.waiting()).toEqual(['start a']);
    });
});

describe('a refusal', () => {
    it('drops the change, tells its caller and goes on', async () => {
        const t = setup(new MemoryStorage());
        t.state.answer = (change) =>
            name(change) === 'stop a'
                ? Promise.reject(refused())
                : Promise.resolve('ok');
        t.outbox.open(1);
        const error = t.outbox.push(stop('a')).catch((e: unknown) => e);
        const after = t.outbox.push(start('b'));

        expect(await error).toMatchObject({ status: 422 });
        expect(await after).toBe('saved');
        expect(t.lost).toEqual([{ name: 'stop a', told: true }]);
        expect(t.sent).toEqual(['stop a', 'start b']);
    });

    it('of a start takes what was done to that stint with it, up to an undo', async () => {
        const storage = new MemoryStorage();
        const before = setup(storage);
        before.state.maySend = false;
        before.outbox.open(1);

        for (const change of [
            start('a'),
            stop('a'),
            start('b'),
            { do: 'remove', stint: stint('a') } as const,
            { do: 'add', stint: stint('a') } as const,
            stop('a'),
        ]) {
            void before.outbox.push(change);
        }

        await settle();

        const t = setup(storage);
        t.state.answer = (change) =>
            name(change) === 'start a'
                ? Promise.reject(refused())
                : Promise.resolve('ok');
        t.outbox.open(1);
        await t.outbox.drain();

        expect(t.sent).toEqual(['start a', 'start b', 'add a', 'stop a']);
        // Nobody here made that call, so somebody has to be told.
        expect(t.lost).toEqual([{ name: 'start a', told: false }]);
    });
});

describe('accounts', () => {
    it('never see or send each other’s changes', async () => {
        const storage = new MemoryStorage();
        const t = setup(storage);
        t.state.answer = () => Promise.reject(offline());
        t.outbox.open(1);
        await t.outbox.push(start('a'));
        t.outbox.open(2);

        expect(t.waiting()).toEqual([]);

        t.state.answer = () => Promise.resolve('ok');
        await t.outbox.push(start('b'));
        await vi.advanceTimersByTimeAsync(600_000);

        expect(t.sent).toEqual(['start a', 'start b']);

        t.outbox.open(1);
        await t.outbox.drain();

        expect(t.sent).toEqual(['start a', 'start b', 'start a']);
    });

    it('send nothing once another one signed in', async () => {
        const t = setup(new MemoryStorage());
        t.state.maySend = false;
        t.outbox.open(1);

        expect(await t.outbox.push(start('a'))).toBe('waiting');
        expect(t.sent).toEqual([]);
    });
});

describe('storage', () => {
    it.each([
        ['missing', null],
        [
            'full',
            Object.assign(new MemoryStorage(), {
                setItem: () => {
                    throw new Error('QuotaExceededError');
                },
            }),
        ],
    ])('that is %s still sends in order', async (_name, storage) => {
        const t = setup(storage);
        t.state.answer = () => Promise.reject(offline());
        t.outbox.open(1);
        void t.outbox.push(start('a'));
        await t.outbox.push(stop('a'));
        t.state.answer = () => Promise.resolve('ok');
        await t.outbox.drain();

        expect(t.saved).toEqual(['start a', 'stop a']);
    });

    it('with rubbish in it is an empty list', () => {
        const storage = new MemoryStorage();
        storage.setItem('stint:outbox:1', '{oops');
        const t = setup(storage);
        t.outbox.open(1);

        expect(t.waiting()).toEqual([]);
    });
});

describe('two tabs', () => {
    /** Like navigator.locks: one at a time, first come first served. */
    function sharedLock(): Lock {
        let last = Promise.resolve();

        return (_name, work) => {
            last = last.then(work);

            return last;
        };
    }

    const leases = (storage: KeyValue) => {
        let tab = 0;

        return () => createLock(undefined, storage, `tab${++tab}`);
    };

    it.each([
        ['navigator.locks', false],
        ['a lease in storage', true],
    ])('send each change once, with %s', async (_name, lease) => {
        const storage = new MemoryStorage();
        const shared = sharedLock();
        const nextLease = leases(storage);
        const one = setup(storage, lease ? nextLease() : shared);
        const two = setup(storage, lease ? nextLease() : shared);
        let busy = 0;
        const slow = async (): Promise<string> => {
            busy += 1;
            expect(busy).toBe(1);
            await new Promise((resolve) => setTimeout(resolve, 100));
            busy -= 1;

            return 'ok';
        };
        one.state.answer = slow;
        two.state.answer = slow;
        one.outbox.open(1);
        two.outbox.open(1);
        void one.outbox.push(start('a'));
        void two.outbox.push(stop('a'));
        void one.outbox.push(start('b'));
        await vi.advanceTimersByTimeAsync(5_000);

        expect([...one.sent, ...two.sent].sort()).toEqual([
            'start a',
            'start b',
            'stop a',
        ]);
        expect(storage.items.size).toBe(0);
    });

    it('a lease of a closed tab runs out', async () => {
        const storage = new MemoryStorage();
        const next = leases(storage);
        void next()('x', () => new Promise(() => undefined));
        await vi.advanceTimersByTimeAsync(100);
        vi.clearAllTimers();
        const work = vi.fn<() => Promise<void>>(() => Promise.resolve());
        void next()('x', work);
        await vi.advanceTimersByTimeAsync(10_000);

        expect(work).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(25_000);

        expect(work).toHaveBeenCalledOnce();
    });
});
