import { usePage } from '@inertiajs/vue3';
import { computed, ref, shallowRef, toRaw } from 'vue';
import { toast } from 'vue-sonner';
import { ApiError, createApi } from './api';
import type { Api } from './api';
import { DEFAULT_COLOR, TAG_COLORS } from './colors';
import { normalizeTitle } from './match';
import { createLock, createOutbox, stintIdOf } from './outbox';
import type { Change, KeyValue, Lock, Queued } from './outbox';
import { MAX_TAGS, tagName } from './parse';
import { currentZoneName, localDay, stintSeconds, toIso } from './time';
import type {
    HistoryPage,
    KnownTask,
    Stint,
    StintState,
    StintStore,
    Tag,
    TagColor,
} from './types';

// What the screens see is always: the server's last answer + the changes it has answered
// since + the changes still waiting in the outbox. Nothing is ever edited in place, so a
// late answer or a page visit can't undo something that was just tapped.

// --- What a change does to the state --------------------------------------------------

const MIN_GO = 60;
const RECENT_GOES = 12;

type Edit = {
    state: StintState;
    nowMs: number;
};

function median(values: number[]): number | null {
    if (values.length === 0) {
        return null;
    }

    const sorted = [...values].sort((a, b) => a - b);
    const middle = sorted.length >> 1;

    return sorted.length % 2 === 1
        ? sorted[middle]
        : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** A go of `seconds` on `date`; under a minute it isn't one. */
function withGo(task: KnownTask, date: string, seconds: number): KnownTask {
    const had = task.recent.some((go) => go.date === date);
    const counts = seconds >= MIN_GO;

    if (!had && !counts) {
        return task;
    }

    const all = task.recent.filter((go) => go.date !== date);

    if (counts) {
        all.push({ date, seconds });
        all.sort((a, b) => a.date.localeCompare(b.date));
    }

    const goes = task.goes + Number(counts) - Number(had);

    // Only the last goes are here. With older ones missing, the median stays the server's
    // until it answers; the extremes can only widen.
    const complete = all.length >= goes;
    const lengths = all.map((go) => go.seconds);
    const known = (value: number | null): number[] =>
        complete || value === null ? [] : [value];

    return {
        ...task,
        goes,
        recent: all.slice(-RECENT_GOES),
        typical: complete ? median(lengths) : (task.typical ?? median(lengths)),
        shortest: lengths.length
            ? Math.min(...lengths, ...known(task.shortest))
            : null,
        longest: lengths.length
            ? Math.max(...lengths, ...known(task.longest))
            : null,
    };
}

/**
 * Counts today's go of a task again, from today's stints. Other days are the server's to
 * count. `also` is a stint of the task that may not be in today's list.
 */
function recount({ state, nowMs }: Edit, title: string, also?: Stint): void {
    const key = normalizeTitle(title);
    const today = localDay(toIso(nowMs), state.timezone);
    const ours = [
        ...state.today,
        ...[state.running, also].filter(
            (s) => s && !state.today.some((t) => t.id === s.id),
        ),
    ].filter((s): s is Stint => !!s && normalizeTitle(s.title) === key);
    const seconds = ours
        .filter((s) => s.ended_at !== null)
        .filter((s) => localDay(s.started_at, state.timezone) === today)
        .reduce((sum, s) => sum + stintSeconds(s, nowMs), 0);
    const latest = ours.reduce<Stint | null>(
        (last, s) => (last && last.started_at >= s.started_at ? last : s),
        null,
    );
    const before = state.known.find((task) => task.key === key);

    if (!before && !latest) {
        return;
    }

    let task: KnownTask = before ?? {
        key,
        title,
        tags: [],
        goes: 0,
        typical: null,
        shortest: null,
        longest: null,
        recent: [],
        last_started_at: '',
    };

    if (latest && latest.started_at >= task.last_started_at) {
        task = {
            ...task,
            title: latest.title,
            tags: latest.tags,
            last_started_at: latest.started_at,
        };
    }

    task = withGo(task, today, seconds);

    const rest = state.known.filter((t) => t.key !== key);

    // Started by mistake and thrown away: not something to suggest again.
    state.known =
        latest === null && task.goes === 0
            ? rest
            : [...rest, task].sort((a, b) =>
                  b.last_started_at.localeCompare(a.last_started_at),
              );
}

function makeTags(state: StintState, names: string[]): void {
    for (const name of names) {
        if (state.tags.some((tag) => tag.name === name)) {
            continue;
        }

        const uses = (color: TagColor): number =>
            state.tags.filter((tag) => tag.color === color).length;
        const color = TAG_COLORS.reduce((best, next) =>
            uses(next) < uses(best) ? next : best,
        );
        // Below zero until the server has given it a real id.
        const id = Math.min(0, ...state.tags.map((tag) => tag.id)) - 1;

        state.tags = [...state.tags, { id, name, color }].sort(byName);
    }
}

const byName = (a: Tag, b: Tag): number =>
    a.name < b.name ? -1 : Number(a.name > b.name);

const find = (state: StintState, id: string): Stint | null =>
    [state.running, ...state.today, state.earlier].find((s) => s?.id === id) ??
    null;

/** The last of these that has finished. */
const lastFinished = (stints: (Stint | null | undefined)[]): Stint | null =>
    stints.reduce<Stint | null>(
        (last, s) =>
            s &&
            s.ended_at !== null &&
            (!last || s.started_at > last.started_at)
                ? s
                : last,
        null,
    );

type Patch = Extract<Change, { do: 'update' }>['patch'];

/** SPEC rule 3: it isn't reopened when someone else has ended it at another time since. */
function patched(stint: Stint, patch: Patch): Stint {
    const { reopen_if_ended_at: undone, ...fields } = patch;

    return {
        ...stint,
        ...fields,
        ...(fields.ended_at === null &&
        undone !== undefined &&
        stint.ended_at !== undone
            ? { ended_at: stint.ended_at }
            : {}),
    };
}

/** Puts a stint in, over an older version of itself. */
function put(
    edit: Edit,
    stint: Stint,
    before: Stint | null = find(edit.state, stint.id),
): void {
    const { state, nowMs } = edit;
    const today = localDay(toIso(nowMs), state.timezone);

    makeTags(state, stint.tags);
    state.today = state.today.filter((s) => s.id !== stint.id);

    if (state.earlier?.id === stint.id) {
        state.earlier = null;
    }

    if (localDay(stint.started_at, state.timezone) === today) {
        state.today = [...state.today, stint].sort((a, b) =>
            b.started_at.localeCompare(a.started_at),
        );
    } else {
        state.earlier = lastFinished([state.earlier, stint]);
    }

    if (stint.ended_at === null) {
        // One runs at a time. If another does, the server has the last word on this one.
        if (state.running === null || state.running.id === stint.id) {
            state.running = stint;
        }
    } else if (state.running?.id === stint.id) {
        state.running = null;
    }

    if (
        before &&
        normalizeTitle(before.title) !== normalizeTitle(stint.title)
    ) {
        recount(edit, before.title);
    }

    recount(edit, stint.title, stint);

    const day = localDay(stint.started_at, state.timezone);

    const spent = (s: Stint): number =>
        s.ended_at === null ? 0 : stintSeconds(s, nowMs);
    const more = before ? spent(stint) - spent(before) : 0;

    // Started before midnight and stopped or reopened: the time goes to the day it began.
    if (more !== 0 && day !== today) {
        state.known = state.known.map((task) => {
            if (task.key !== normalizeTitle(stint.title)) {
                return task;
            }

            const earlier = task.recent.find((go) => go.date === day);

            return withGo(task, day, (earlier?.seconds ?? 0) + more);
        });
    }
}

function take(edit: Edit, stint: Stint): void {
    const { state } = edit;
    const before = find(state, stint.id);

    if (!before) {
        return;
    }

    state.today = state.today.filter((s) => s.id !== stint.id);

    if (state.earlier?.id === stint.id) {
        state.earlier = null;
    }

    if (state.running?.id === stint.id) {
        state.running = null;
    }

    recount(edit, before.title);
}

function end(stint: Stint, endedAt: string): Stint {
    return {
        ...stint,
        ended_at: endedAt < stint.started_at ? stint.started_at : endedAt,
    };
}

/**
 * The state after these changes, by the server's rules (docs/SPEC.md). Doing a change that's
 * already in the state alters nothing, so it's safe when it isn't certain.
 */
export function applyChanges(
    before: StintState,
    changes: readonly Change[],
    nowMs: number,
): StintState {
    const state = { ...before };
    const edit: Edit = { state, nowMs };

    for (const change of changes) {
        if (change.do === 'start') {
            const { stint } = change;

            if (find(state, stint.id)) {
                continue;
            }

            const { running } = state;
            const others = running
                ? [running, ...state.today.filter((s) => s.id !== running.id)]
                : state.today;
            const next = others
                .map((s) => s.started_at)
                .filter((at) => at > stint.started_at)
                .sort()[0];

            if (next !== undefined) {
                // An offline start that comes late: as if it had come in order, it ends
                // whatever was going on and ends itself where the next one began.
                for (const other of others) {
                    if (
                        other.started_at <= stint.started_at &&
                        other.ended_at === next
                    ) {
                        put(edit, end(other, stint.started_at));
                    }
                }

                put(edit, end(stint, next));
            } else {
                if (running) {
                    put(edit, end(running, stint.started_at));
                }

                put(edit, stint);
            }
        } else if (change.do === 'stop') {
            const stint = find(state, change.id);

            // Another device's start can have ended it already, later than it really did.
            if (
                stint &&
                (stint.ended_at === null || change.ended_at < stint.ended_at)
            ) {
                put(edit, end(stint, change.ended_at));
            }
        } else if (change.do === 'update') {
            const stint = find(state, change.id) ?? change.before;

            if (stint) {
                put(edit, patched(stint, change.patch), stint);
            }
        } else if (change.do === 'add') {
            put(edit, change.stint);
        } else {
            take(edit, change.stint);
        }
    }

    return state;
}

// --- The store ------------------------------------------------------------------------

/** What another tab of the same browser is told. */
type TabMessage = { user: number } & (
    | { type: 'queued' }
    | { type: 'saved'; key: string; done: Change[]; at: number }
    | {
          type: 'refused';
          queued: Queued;
          status: number;
          message: string;
          errors: Record<string, string[]>;
      }
    | { type: 'state'; state: StintState }
);

export type StoreDeps = {
    api: Api;
    storage: KeyValue | null;
    lock: Lock;
    /** To the other tabs, and from them. */
    channel: {
        post: (message: unknown) => void;
        listen: (hear: (message: unknown) => void) => void;
    } | null;
    /** Who's signed in on this page, null on the sign-in pages. */
    userId: () => number | null;
    newId: () => string;
    deviceTimezone: () => string;
    /** Whether the tab can be seen. */
    visible: () => boolean;
    /** One sentence for a toast. */
    onError: (message: string) => void;
    /** Another account signed in with this browser while this tab was open. */
    onOtherUser: () => void;
};

export type Engine = StintStore & {
    /** The tab is looked at again, or the connection is back. */
    wake: () => void;
    /** The browser put the page back as it was left, maybe hours ago. */
    thaw: () => void;
};

const EMPTY: StintState = {
    server_now: '1970-01-01T00:00:00Z',
    timezone: 'UTC',
    running: null,
    today: [],
    earlier: null,
    tags: [],
    known: [],
};

const USER_KEY = 'stint:user';
const REFRESH_GAP = 15_000;
/** How often a page that's being looked at asks what other devices did. */
const WATCH_GAP = 45_000;
/** How far the clocks behind two answers may disagree on which came first. */
const ORDER_SLACK = 2_000;

/** A device's clock may be this far ahead before it's corrected; the server cuts that off. */
const CLOCK_SLACK = 5_000;

type Answer = { done: Change[]; at: number | null };

/**
 * The stint as the server ended it, when that's the ending asked for here: the same moment, or
 * a few seconds less because this clock is ahead. Otherwise another device ended it.
 */
function sameEnding(asked: Stint, done: readonly Change[]): Stint | null {
    for (const change of done) {
        if (
            change.do === 'add' &&
            change.stint.id === asked.id &&
            change.stint.ended_at !== null &&
            asked.ended_at !== null
        ) {
            const cut =
                Date.parse(asked.ended_at) - Date.parse(change.stint.ended_at);

            return cut >= 0 && cut <= CLOCK_SLACK + 1_000 ? change.stint : null;
        }
    }

    return null;
}

export function createStore(deps: StoreDeps): Engine {
    const { api } = deps;

    let user: number | null = null;
    let base: StintState = EMPTY;
    /** Saved changes a slower answer might not have in it yet. `at` is the server's time. */
    let saved: { change: Change; at: number }[] = [];
    let lastRefresh = 0;
    let refreshing: Promise<void> | null = null;
    let refreshAgain = false;
    let shownDay = '';
    let triedTimezone = '';
    /** What this tab stopped, as it was then: "Carry on" undoes that ending and no other. */
    const stoppedHere = new Map<string, Stint>();

    const view = shallowRef<StintState>(EMPTY);
    const pending = ref(0);

    // --- The clock ---

    /** Server time minus device time. */
    let offset = 0;

    /** Small differences are the trip of the answer, not a wrong clock. */
    const serverNow = (): number =>
        Date.now() + (offset > -CLOCK_SLACK && offset < 2_000 ? 0 : offset);

    const now = ref(serverNow());
    let ticker: ReturnType<typeof setTimeout> | undefined;

    /**
     * A page was made some time before it got here, so its time is the earliest it can be. One
     * that's behind this device proves nothing: it may be old, and believing it would
     * back-date the next start. False when that has to be asked.
     */
    function readPageClock(iso: string): boolean {
        const least = Date.parse(iso) - Date.now();
        offset = Math.max(offset, least);

        return least > -CLOCK_SLACK;
    }

    function readAnswerClock(iso: string, askedAt: number): void {
        const least = Date.parse(iso) - Date.now();
        // server_now is cut to the second, hence the extra one.
        const most = Date.parse(iso) + 1_000 - askedAt;

        if (offset < least || offset > most) {
            // A little early is harmless; a start in the future would be cut by the server.
            offset = least;
        }
    }

    function tick(): void {
        clearTimeout(ticker);
        now.value = serverNow();
        const { running } = view.value;

        if (running) {
            if (localDay(toIso(now.value), view.value.timezone) !== shownDay) {
                // Midnight passed: show() leaves yesterday out and ticks again.
                show();

                return;
            }

            const going = now.value - Date.parse(running.started_at);
            const intoSecond = ((going % 1000) + 1000) % 1000;
            ticker = setTimeout(tick, 1000 - intoSecond);
        }
    }

    // --- Server state + changes = view ---

    function show(): void {
        const at = serverNow();
        const next = applyChanges(
            base,
            outbox.list().map((queued) => queued.change),
            at,
        );
        const today = localDay(toIso(at), next.timezone);
        const isToday = (s: Stint): boolean =>
            localDay(s.started_at, next.timezone) === today;

        view.value = {
            ...next,
            today: next.today.filter(isToday),
            earlier: lastFinished([
                next.earlier,
                ...next.today.filter((s) => !isToday(s)),
            ]),
        };
        shownDay = today;
        pending.value = outbox.list().length;
        tick();
    }

    /** Take in a newer state; false when it's older than what's here. */
    function accept(state: StintState): boolean {
        // The back button shows a page with the props it had when it was left.
        if (state.server_now < base.server_now) {
            return false;
        }

        const madeAt = Date.parse(state.server_now);
        saved = saved.filter(({ at }) => at + ORDER_SLACK >= madeAt);
        base = applyChanges(
            state,
            saved.map(({ change }) => change),
            serverNow(),
        );
        lastRefresh = Date.now();
        show();

        return true;
    }

    function keep(done: Change[], at: number): void {
        base = applyChanges(base, done, serverNow());
        saved.push(...done.map((change) => ({ change, at })));

        for (const [id, asked] of stoppedHere) {
            stoppedHere.set(id, sameEnding(asked, done) ?? asked);
        }
    }

    const tell = (message: TabMessage): void => deps.channel?.post(message);

    // --- Saving ---

    /** The stint is saved, but an account has room for 300 tags (SPEC). */
    function tellLeftOut(names: string[] | undefined): void {
        if (names?.length) {
            deps.onError(
                `You have 300 tags already, so ${names.join(', ')} wasn’t added. Remove a tag first, in Settings.`,
            );
        }
    }

    type Kept = { stint: Stint; tags_left_out?: string[] };

    async function send(change: Change): Promise<Answer> {
        if (change.do === 'start') {
            const { stint } = change;
            const { data, at } = await api.request<{
                stint: Stint;
                stopped: Stint | null;
                tags_left_out?: string[];
            }>('POST', '/data/stints/start', {
                id: stint.id,
                title: stint.title,
                tags: stint.tags,
                planned_minutes: stint.planned_minutes,
                started_at: stint.started_at,
                source: stint.source,
            });
            tellLeftOut(data.tags_left_out);

            return {
                done: [
                    ...(data.stopped
                        ? [{ do: 'add' as const, stint: data.stopped }]
                        : []),
                    { do: 'start', stint },
                    { do: 'add', stint: data.stint },
                ],
                at,
            };
        }

        if (change.do === 'remove') {
            try {
                const { at } = await api.request(
                    'DELETE',
                    `/data/stints/${change.stint.id}`,
                );

                return { done: [change], at };
            } catch (error) {
                // Already gone is what was asked for.
                if (error instanceof ApiError && error.status === 404) {
                    return { done: [change], at: null };
                }

                throw error;
            }
        }

        const { data, at } = await (change.do === 'stop'
            ? api.request<Kept>('POST', `/data/stints/${change.id}/stop`, {
                  ended_at: change.ended_at,
              })
            : change.do === 'update'
              ? api.request<Kept>(
                    'PATCH',
                    `/data/stints/${change.id}`,
                    change.patch,
                )
              : api.request<Kept>('POST', '/data/stints', change.stint));
        tellLeftOut(data.tags_left_out);

        return { done: [{ do: 'add', stint: data.stint }], at };
    }

    const sameUser = (of: number): boolean => {
        if (deps.userId() !== of) {
            return false;
        }

        try {
            return (
                !deps.storage || deps.storage.getItem(USER_KEY) === String(of)
            );
        } catch {
            return true;
        }
    };

    const outbox = createOutbox<Answer>({
        storage: deps.storage,
        lock: deps.lock,
        newKey: deps.newId,
        send,
        maySend: sameUser,
        onChange: show,
        adjust(waiting, { done }) {
            if (
                waiting.do !== 'update' ||
                !waiting.before ||
                waiting.patch.reopen_if_ended_at === undefined
            ) {
                return waiting;
            }

            const ended = sameEnding(waiting.before, done);

            return ended?.ended_at
                ? {
                      ...waiting,
                      before: ended,
                      patch: {
                          ...waiting.patch,
                          reopen_if_ended_at: ended.ended_at,
                      },
                  }
                : waiting;
        },
        onSaved(queued, answer) {
            const at = answer.at ?? Date.now() + offset;
            keep(answer.done, at);

            if (user !== null) {
                tell({
                    user,
                    type: 'saved',
                    key: queued.key,
                    done: answer.done,
                    at,
                });
            }
        },
        onRefused(queued, error, told) {
            if (user !== null) {
                tell({
                    user,
                    type: 'refused',
                    queued,
                    status: error.status,
                    message: error.message,
                    errors: error.errors,
                });
            }

            if (!told) {
                complain(queued.change, error);
            }

            void refresh();
        },
        // New tags get their real ids, and the server's statistics replace the estimate.
        onEmptied: () => void refresh(),
    });

    function complain(change: Change, error: ApiError): void {
        const title =
            'stint' in change
                ? change.stint.title
                : (find(view.value, change.id)?.title ?? 'A change');

        deps.onError(`${title} wasn't saved. ${error.message}`);
    }

    /** The outcome, with failures left for the caller who waits for it, or else nobody. */
    function push(change: Change): Promise<void> {
        // A copy: forms hand over reactive objects that they keep editing.
        const copy = JSON.parse(JSON.stringify(change)) as Change;
        const result = outbox.push(copy).then(() => undefined);
        result.catch(() => undefined);

        if (user !== null) {
            tell({ user, type: 'queued' });
        }

        return result;
    }

    /** start() and stop() have no promise to reject, so a refusal becomes a toast. */
    function pushAndTell(change: Change): void {
        push(change).catch((error: unknown) => {
            if (error instanceof ApiError) {
                complain(change, error);
            }
        });
    }

    // --- Asking ---

    function refresh(): Promise<void> {
        if (refreshing) {
            // The question on its way was asked before whatever made someone ask again.
            refreshAgain = true;

            return refreshing;
        }

        const ask = async (): Promise<void> => {
            do {
                refreshAgain = false;
                await askState();
            } while (refreshAgain);
        };

        refreshing = ask().finally(() => (refreshing = null));

        return refreshing;
    }

    let watching: ReturnType<typeof setTimeout> | undefined;

    /** Keeps an open page right by itself, also an idle one past midnight. */
    function watchServer(): void {
        clearTimeout(watching);

        if (!deps.visible()) {
            // wake() starts it again.
            return;
        }

        const due = lastRefresh + WATCH_GAP - Date.now();
        watching = setTimeout(
            () => {
                if (deps.visible()) {
                    if (
                        localDay(toIso(serverNow()), view.value.timezone) !==
                        shownDay
                    ) {
                        show();
                    }

                    if (!refreshing && Date.now() - lastRefresh >= WATCH_GAP) {
                        void refresh();
                    }
                }

                watchServer();
            },
            Math.min(WATCH_GAP, Math.max(1_000, due)),
        );
    }

    async function askState(): Promise<void> {
        const of = user;
        // Also when it fails or isn't allowed: the next try is a full gap away.
        lastRefresh = Date.now();

        if (of === null || !sameUser(of)) {
            return;
        }

        const askedAt = Date.now();

        try {
            const { data } = await api.request<StintState>(
                'GET',
                '/data/state',
            );

            if (user !== of) {
                return;
            }

            readAnswerClock(data.server_now, askedAt);

            if (accept(data)) {
                tell({ user: of, type: 'state', state: data });
            }
        } catch (error) {
            // Offline or a hiccup: what's on the screen stays, and focus asks again.
            if (!(error instanceof ApiError)) {
                throw error;
            }
        }
    }

    async function sendTimezone(): Promise<void> {
        const timezone = deps.deviceTimezone();

        if (
            timezone === '' ||
            timezone === base.timezone ||
            timezone === triedTimezone
        ) {
            return;
        }

        triedTimezone = timezone;

        try {
            await api.request('PUT', '/data/timezone', { timezone });
            await refresh();
        } catch (error) {
            // A zone name the server doesn't know stays tried; anything else may work later.
            if (!(error instanceof ApiError && error.kind === 'refused')) {
                triedTimezone = '';
            }
        }
    }

    deps.channel?.listen((heard) => {
        const message = heard as TabMessage;

        if (message.user !== user) {
            return;
        }

        if (message.type === 'queued') {
            outbox.reload();
        } else if (message.type === 'saved') {
            keep(message.done, message.at);
            outbox.reload();
            outbox.resolveElsewhere(message.key, null);
        } else if (message.type === 'refused') {
            outbox.reload();
            outbox.resolveElsewhere(
                message.queued.key,
                new ApiError(
                    'refused',
                    message.message,
                    message.status,
                    message.errors,
                ),
            );
        } else {
            accept(message.state);
        }
    });

    /** A long sentence said out loud still starts: the server takes 200 characters. */
    const shortTitle = (title: string): string =>
        Array.from(title.trim().replace(/\s+/g, ' '))
            .slice(0, 200)
            .join('')
            .trim();

    const cleanTags = (tags: string[]): string[] =>
        [...new Set(tags.map(tagName).filter((name) => name !== ''))]
            .slice(0, MAX_TAGS)
            .sort();

    /** The tag's id at the server. One made a moment ago doesn't have it yet. */
    async function realTagId(id: number): Promise<number> {
        if (id > 0) {
            return id;
        }

        const name = view.value.tags.find((tag) => tag.id === id)?.name;
        await outbox.drain();
        await refresh();
        const real = view.value.tags.find((tag) => tag.name === name)?.id;

        if (real === undefined || real < 0) {
            throw new ApiError(
                'offline',
                'This tag is still waiting for a connection.',
            );
        }

        return real;
    }

    /** After a tag changed: everything that's shown uses the new names. */
    function takeTags(tags: Tag[], from?: string, to?: string): void {
        const swap = <T extends { tags: string[] }>(item: T): T =>
            from === undefined || !item.tags.includes(from)
                ? item
                : {
                      ...item,
                      tags: [
                          ...new Set(
                              item.tags.flatMap((name) =>
                                  name !== from ? name : (to ?? []),
                              ),
                          ),
                      ].sort(),
                  };

        base = {
            ...base,
            tags,
            running: base.running && swap(base.running),
            today: base.today.map(swap),
            earlier: base.earlier && swap(base.earlier),
            known: base.known.map(swap),
        };
        // An answer that's still on its way may have the old names: these would come back.
        saved = saved.map(({ change, at }) => ({
            at,
            change:
                'stint' in change
                    ? { ...change, stint: swap(change.stint) }
                    : change,
        }));
        show();
    }

    return {
        running: computed(() => view.value.running),
        today: computed(() => view.value.today),
        earlier: computed(() => view.value.earlier),
        tags: computed(() => view.value.tags),
        known: computed(() => view.value.known),
        timezone: computed(() => view.value.timezone),
        elapsed: computed(() =>
            view.value.running
                ? stintSeconds(view.value.running, now.value)
                : 0,
        ),
        pending,

        hydrate(state) {
            const who = deps.userId();

            if (who === null) {
                return;
            }

            if (who !== user) {
                user = who;
                base = EMPTY;
                saved = [];
                stoppedHere.clear();
                offset = 0;
                triedTimezone = '';

                try {
                    deps.storage?.setItem(USER_KEY, String(who));
                } catch {
                    // No storage: then there's no shared outbox to protect either.
                }

                outbox.open(who);
            }

            const first = base === EMPTY;
            const clear = readPageClock(state.server_now);
            accept(toRaw(state));

            // Either this device's clock is fast or the page came from a cache.
            if (first && !clear) {
                void refresh();
            }

            watchServer();

            if (outbox.list().length > 0) {
                void outbox.drain();
            }

            void sendTimezone();
        },

        refresh,

        start(input) {
            const { running } = view.value;
            const at = toIso(serverNow());
            const planned = input.plannedMinutes ?? null;
            const stint: Stint = {
                id: deps.newId(),
                title: shortTitle(input.title),
                tags: cleanTags(input.tags ?? []),
                // Never before what runs, or the server would file it as the older of the two.
                started_at:
                    running && running.started_at > at
                        ? running.started_at
                        : at,
                ended_at: null,
                planned_minutes:
                    planned !== null && planned >= 1 && planned <= 720
                        ? Math.round(planned)
                        : null,
                source: input.source ?? 'web',
            };

            if (running) {
                stoppedHere.set(running.id, end(running, stint.started_at));
            }

            pushAndTell({ do: 'start', stint });

            return stint;
        },

        stop(endedAt) {
            const { running } = view.value;

            if (!running) {
                return null;
            }

            const at = toIso(serverNow());
            const stopped = end(
                running,
                endedAt !== undefined && endedAt < at ? endedAt : at,
            );
            stoppedHere.set(running.id, stopped);
            pushAndTell({
                do: 'stop',
                id: running.id,
                ended_at: stopped.ended_at ?? at,
            });

            return stopped;
        },

        update(id, patch) {
            const before = stoppedHere.get(id) ?? find(view.value, id);
            stoppedHere.delete(id);

            return push({
                do: 'update',
                id,
                patch: {
                    ...patch,
                    ...(patch.tags ? { tags: cleanTags(patch.tags) } : {}),
                    ...(patch.ended_at === null && before?.ended_at
                        ? { reopen_if_ended_at: before.ended_at }
                        : {}),
                },
                ...(patch.ended_at === null && before?.ended_at
                    ? { before }
                    : {}),
            });
        },

        remove: (stint) => push({ do: 'remove', stint }),

        restore: (stint) => push({ do: 'add', stint }),

        async add(input) {
            const stint: Stint = {
                ...input,
                id: deps.newId(),
                title: input.title.trim(),
                tags: cleanTags(input.tags),
                source: 'web',
            };

            await push({ do: 'add', stint });

            return stint;
        },

        async history(query) {
            // The list comes from the server, so let it have the latest changes first.
            await outbox.drain();

            const search = new URLSearchParams();

            for (const [key, value] of Object.entries(query)) {
                if (value) {
                    search.set(key, value);
                }
            }

            const asked = search.toString();
            const { data } = await api.request<HistoryPage>(
                'GET',
                `/data/stints${asked === '' ? '' : `?${asked}`}`,
            );

            return {
                ...data,
                stints: overlay(
                    data.stints,
                    outbox.list().map((queued) => queued.change),
                ),
            };
        },

        colorOf(tags) {
            const first = [...tags]
                .sort()
                .map((name) => view.value.tags.find((t) => t.name === name))
                .find((tag) => tag !== undefined);

            return first?.color ?? DEFAULT_COLOR;
        },

        async saveTag(id, patch) {
            const real = await realTagId(id);
            const from = view.value.tags.find((tag) => tag.id === real)?.name;
            const name =
                patch.name === undefined ? undefined : tagName(patch.name);
            // Waiting starts and edits still use the old name, and would make it again.
            await outbox.drain();
            const { data } = await api.request<{ tags: Tag[] }>(
                'PATCH',
                `/data/tags/${real}`,
                { ...patch, ...(name === undefined ? {} : { name }) },
            );
            takeTags(data.tags, name === undefined ? undefined : from, name);
            void refresh();
        },

        async removeTag(id) {
            const real = await realTagId(id);
            const from = view.value.tags.find((tag) => tag.id === real)?.name;
            await outbox.drain();
            const { data } = await api.request<{ tags: Tag[] }>(
                'DELETE',
                `/data/tags/${real}`,
            );
            takeTags(data.tags, from);
            void refresh();
        },

        thaw() {
            // The device's clock can have been set since.
            offset = 0;
            lastRefresh = 0;
            this.wake();
        },

        wake() {
            tick();
            watchServer();

            if (user === null || deps.userId() === null) {
                return;
            }

            if (!sameUser(user)) {
                deps.onOtherUser();

                return;
            }

            show();
            void outbox.drain();

            // One question per 15 seconds, however often it's focused.
            if (deps.visible() && Date.now() - lastRefresh >= REFRESH_GAP) {
                void refresh();
            }
        },
    };
}

/** Changes that are still waiting, on a list the server gave. */
function overlay(stints: Stint[], changes: readonly Change[]): Stint[] {
    let list = stints;

    for (const change of changes) {
        const id = stintIdOf(change);

        if (change.do === 'remove') {
            list = list.filter((s) => s.id !== id);
        } else if (change.do === 'update') {
            list = list.map((s) =>
                s.id === id ? patched(s, change.patch) : s,
            );
        } else if (change.do === 'stop') {
            list = list.map((s) =>
                s.id === id &&
                (s.ended_at === null || change.ended_at < s.ended_at)
                    ? end(s, change.ended_at)
                    : s,
            );
        }
    }

    return list;
}

// --- In the browser -------------------------------------------------------------------

/** randomUUID needs https (or localhost); getRandomValues doesn't. */
export function newUuid(source: Partial<Crypto> = crypto): string {
    if (source.randomUUID) {
        return source.randomUUID();
    }

    const bytes = new Uint8Array(16);
    source.getRandomValues?.(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'));

    return [
        hex.slice(0, 4),
        hex.slice(4, 6),
        hex.slice(6, 8),
        hex.slice(8, 10),
        hex.slice(10),
    ]
        .map((part) => part.join(''))
        .join('-');
}

function browserStorage(): KeyValue | null {
    try {
        // Reading the property itself throws when a browser blocks site data.
        return window.localStorage;
    } catch {
        return null;
    }
}

function browserChannel(): StoreDeps['channel'] {
    if (typeof BroadcastChannel === 'undefined') {
        return null;
    }

    const channel = new BroadcastChannel('stint');

    return {
        // As text, because reactive objects can't be posted.
        post: (message) => channel.postMessage(JSON.stringify(message)),
        listen: (hear) =>
            channel.addEventListener('message', (event: MessageEvent<string>) =>
                hear(JSON.parse(event.data)),
            ),
    };
}

function browserStore(): Engine {
    const page = usePage();
    const storage = browserStorage();
    const store = createStore({
        api: createApi({
            fetch: (url, init) => window.fetch(url, init),
            cookies: () => document.cookie,
            onSignedOut: () => {
                if (window.location.pathname !== '/login') {
                    window.location.assign('/login');
                }
            },
        }),
        storage,
        lock: createLock(navigator.locks, storage, newUuid()),
        channel: browserChannel(),
        // Guests have no user, whatever the type says.
        userId: () => page.props.auth?.user?.id ?? null,
        newId: newUuid,
        deviceTimezone: () =>
            currentZoneName(
                Intl.DateTimeFormat().resolvedOptions().timeZone ?? '',
            ),
        visible: () => document.visibilityState === 'visible',
        onError: (message) => toast.error(message),
        onOtherUser: () => window.location.reload(),
    });

    window.addEventListener('online', store.wake);
    window.addEventListener('focus', store.wake);
    window.addEventListener('pageshow', (event) =>
        event.persisted ? store.thaw() : store.wake(),
    );
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            store.wake();
        }
    });

    return store;
}

let shared: Engine | null = null;

/** The one store of this tab. */
export function useStint(): StintStore {
    shared ??= browserStore();

    return shared;
}
