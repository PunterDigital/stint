import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vite-plus/test';
import { watch } from 'vue';
import { ApiError } from './api';
import type { Api, ApiAnswer, Method } from './api';
import { normalizeTitle } from './match';
import type { KeyValue, Lock } from './outbox';
import { applyChanges, createStore, newUuid } from './store';
import type { Engine, StoreDeps } from './store';
import { toIso } from './time';
import type { KnownTask, Stint, StintPatch, StintState, Tag } from './types';

const NOW = Date.parse('2026-12-15T10:00:00Z');

class MemoryStorage implements KeyValue {
    items = new Map<string, string>();
    getItem = (key: string) => this.items.get(key) ?? null;
    setItem = (key: string, value: string) => void this.items.set(key, value);
    removeItem = (key: string) => void this.items.delete(key);
}

const stint = (over: Partial<Stint> = {}): Stint => ({
    id: 'a',
    title: 'Write report',
    tags: [],
    started_at: '2026-12-15T09:00:00Z',
    ended_at: null,
    planned_minutes: null,
    source: 'web',
    ...over,
});

const known = (over: Partial<KnownTask> = {}): KnownTask => ({
    key: 'write report',
    title: 'Write report',
    tags: [],
    goes: 0,
    typical: null,
    shortest: null,
    longest: null,
    recent: [],
    last_started_at: '2026-12-01T09:00:00Z',
    ...over,
});

const state = (over: Partial<StintState> = {}): StintState => ({
    server_now: toIso(Date.now()),
    timezone: 'Europe/London',
    running: null,
    today: [],
    earlier: null,
    tags: [],
    known: [],
    ...over,
});

const refusal = (status: number, message: string) =>
    new ApiError('refused', message, status);

/** The server's rules, as far as these tests need them. */
class FakeServer {
    stints = new Map<string, Stint>();
    tags: Tag[] = [];
    timezone = 'Europe/London';
    known: KnownTask[] = [];
    online = true;
    /** Server clock minus device clock. */
    skew = 0;
    delay = 50;
    calls: string[] = [];
    refuse: ((call: string) => ApiError | null) | null = null;
    maxTags = 300;

    now = (): string => toIso(Date.now() + this.skew);
    running = (): Stint | null =>
        [...this.stints.values()].find((s) => s.ended_at === null) ?? null;

    /** With maxTags tags, new ones are left out. */
    private leftOut: string[] = [];

    private save(asked: Stint): Stint {
        const has = (name: string) => this.tags.some((t) => t.name === name);
        const room = this.maxTags - this.tags.length;
        this.leftOut = asked.tags.filter((n) => !has(n)).slice(room);
        const s = {
            ...asked,
            tags: asked.tags.filter((n) => !this.leftOut.includes(n)),
        };

        for (const name of s.tags) {
            if (!has(name)) {
                this.tags.push({
                    id: this.tags.length + 1,
                    name,
                    color: 'plum',
                });
            }
        }

        this.stints.set(s.id, s);

        return s;
    }

    state(): StintState {
        return state({
            server_now: this.now(),
            timezone: this.timezone,
            running: this.running(),
            today: [...this.stints.values()]
                .filter((s) => s.started_at.startsWith(this.now().slice(0, 10)))
                .sort((a, b) => b.started_at.localeCompare(a.started_at)),
            earlier:
                [...this.stints.values()]
                    .filter((s) => s.ended_at !== null)
                    .filter((s) => s.started_at < this.now().slice(0, 10))
                    .sort((a, b) => b.started_at.localeCompare(a.started_at))
                    .at(0) ?? null,
            tags: [...this.tags],
            known: this.known,
        });
    }

    private handle(method: Method, path: string, body: unknown): unknown {
        const [, , what, id, verb] = path.split('?')[0].split('/');

        if (what === 'state') {
            return this.state();
        }

        if (what === 'timezone') {
            this.timezone = (body as { timezone: string }).timezone;

            return null;
        }

        if (what === 'tags') {
            const tag = this.tags.find((t) => String(t.id) === id);

            if (!tag) {
                throw refusal(404, 'That tag is no longer there.');
            }

            const renamed = (body as Partial<Tag> | undefined)?.name;
            this.tags =
                method === 'DELETE'
                    ? this.tags.filter((t) => t !== tag)
                    : this.tags.map((t) =>
                          t === tag ? { ...t, ...(body as Partial<Tag>) } : t,
                      );

            for (const s of this.stints.values()) {
                this.stints.set(s.id, {
                    ...s,
                    tags: s.tags.flatMap((n) =>
                        n === tag.name ? (renamed ?? []) : n,
                    ),
                });
            }

            return { tags: this.tags };
        }

        if (method === 'GET') {
            return { stints: [...this.stints.values()], next_cursor: null };
        }

        if (id === 'start') {
            const input = body as Stint;
            const stored = this.stints.get(input.id);

            if (stored) {
                return { stint: stored, stopped: null };
            }

            const started_at =
                input.started_at > this.now() ? this.now() : input.started_at;
            const before = this.running();

            if (before && before.started_at > started_at) {
                return {
                    stint: this.save({
                        ...input,
                        started_at,
                        ended_at: before.started_at,
                    }),
                    stopped: null,
                };
            }

            const stopped = before
                ? this.save({ ...before, ended_at: started_at })
                : null;

            return {
                stint: this.save({ ...input, started_at, ended_at: null }),
                stopped,
            };
        }

        if (id === undefined) {
            const input = body as Stint;

            if (input.ended_at === null && this.running()) {
                throw refusal(409, 'Something else is running.');
            }

            return { stint: this.stints.get(input.id) ?? this.save(input) };
        }

        const stored = this.stints.get(id);

        if (!stored) {
            throw refusal(404, 'That stint is no longer there.');
        }

        if (method === 'DELETE') {
            this.stints.delete(id);

            return null;
        }

        if (verb === 'stop') {
            const { ended_at } = body as { ended_at: string };

            const end = ended_at > this.now() ? this.now() : ended_at;

            return {
                stint:
                    stored.ended_at && stored.ended_at <= end
                        ? stored
                        : this.save({ ...stored, ended_at: end }),
            };
        }

        const { reopen_if_ended_at: undone, ...patch } = body as StintPatch & {
            reopen_if_ended_at?: string;
        };

        if (undone !== undefined && undone !== stored.ended_at) {
            delete patch.ended_at;
        }

        return { stint: this.save({ ...stored, ...patch }) };
    }

    api: Api = {
        request: async <T>(
            method: Method,
            path: string,
            body?: unknown,
        ): Promise<ApiAnswer<T>> => {
            const call = `${method} ${path}`;
            this.calls.push(call);
            const pause = () =>
                new Promise((resolve) => setTimeout(resolve, this.delay / 2));
            await pause();

            if (!this.online) {
                throw new ApiError('offline', 'No connection.');
            }

            const error = this.refuse?.(call);

            if (error) {
                throw error;
            }

            this.leftOut = [];
            const answer = this.handle(method, path, body);
            const data = (
                this.leftOut.length
                    ? { ...(answer as object), tags_left_out: this.leftOut }
                    : answer
            ) as T;
            const at = Date.parse(this.now());
            await pause();

            return { data, at };
        },
    };
}

let ids = 0;

function setup(over: Partial<StoreDeps> = {}, server = new FakeServer()) {
    const onError = vi.fn<(message: string) => void>();
    const onOtherUser = vi.fn<() => void>();
    const who = { id: 1 as number | null };
    const store = createStore({
        api: server.api,
        storage: new MemoryStorage(),
        lock: (_name, work) => work(),
        channel: null,
        userId: () => who.id,
        newId: () => `id${++ids}`,
        deviceTimezone: () => 'Europe/London',
        visible: () => true,
        onError,
        onOtherUser,
        ...over,
    });

    return { store, server, onError, onOtherUser, who };
}

/** Every title the running stint had, to catch a flicker. */
function recordRunning(store: Engine): (string | null)[] {
    const seen: (string | null)[] = [];
    watch(
        store.running,
        (s) => {
            const title = s?.title ?? null;

            if (seen.at(-1) !== title || seen.length === 0) {
                seen.push(title);
            }
        },
        { immediate: true, flush: 'sync' },
    );

    return seen;
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
});
afterEach(() => void vi.useRealTimers());

const pass = (ms = 1_000) => vi.advanceTimersByTimeAsync(ms);

describe('starting and stopping', () => {
    it('shows at once and saves in the background', async () => {
        const { store, server } = setup();
        store.hydrate(server.state());
        const started = store.start({
            title: ' Write  report ',
            tags: ['Deep', 'admin', 'deep'],
            plannedMinutes: 30,
        });

        expect(store.running.value).toEqual(started);
        expect(started).toMatchObject({
            title: 'Write report',
            tags: ['admin', 'deep'],
            planned_minutes: 30,
            started_at: '2026-12-15T10:00:00Z',
        });
        expect(store.today.value).toEqual([started]);
        expect(store.pending.value).toBe(1);

        await pass();

        expect(store.pending.value).toBe(0);
        expect(server.running()).toEqual(started);
        expect(store.running.value).toEqual(started);
    });

    it('a start ends what runs, with one request', async () => {
        const { store, server } = setup();
        store.hydrate(server.state());
        const first = store.start({ title: 'One' });
        await pass(90_000);
        const second = store.start({ title: 'Two' });

        expect(store.running.value?.id).toBe(second.id);
        expect(store.today.value.map((s) => [s.title, s.ended_at])).toEqual([
            ['Two', null],
            ['One', second.started_at],
        ]);

        await pass();

        expect(server.stints.get(first.id)?.ended_at).toBe(second.started_at);
        expect(server.calls.filter((c) => c.startsWith('POST'))).toHaveLength(
            2,
        );
    });

    it('stop gives back what was stopped, now or earlier', async () => {
        const { store, server } = setup();

        expect(store.stop()).toBeNull();

        server.stints.set('a', stint());
        store.hydrate(server.state());

        expect(store.stop('2026-12-15T09:30:00Z')).toEqual(
            stint({ ended_at: '2026-12-15T09:30:00Z' }),
        );
        expect(store.running.value).toBeNull();
        expect(store.elapsed.value).toBe(0);

        await pass();

        expect(server.stints.get('a')?.ended_at).toBe('2026-12-15T09:30:00Z');
    });

    it('never stops before the start or after now', () => {
        const { store } = setup();
        const hydrate = () =>
            store.hydrate(state({ running: stint(), today: [stint()] }));
        hydrate();

        expect(store.stop('2026-12-15T08:00:00Z')?.ended_at).toBe(
            '2026-12-15T09:00:00Z',
        );

        const other = setup();
        other.store.hydrate(state({ running: stint(), today: [stint()] }));

        expect(other.store.stop('2026-12-15T23:00:00Z')?.ended_at).toBe(
            '2026-12-15T10:00:00Z',
        );
    });

    it('cuts a title the server would refuse', () => {
        const { store } = setup();
        store.hydrate(state());

        expect(store.start({ title: 'é'.repeat(300) }).title).toHaveLength(200);
    });
});

describe('offline', () => {
    it('keeps going and replays in order when the connection is back', async () => {
        const { store, server } = setup();
        store.hydrate(server.state());
        server.online = false;
        const one = store.start({ title: 'One' });
        await pass(120_000);
        const two = store.start({ title: 'Two' });
        await pass(60_000);
        store.stop();

        expect(store.pending.value).toBe(3);
        expect(store.running.value).toBeNull();

        await pass(100);
        server.online = true;
        server.calls = [];
        store.wake();
        await pass();

        expect(server.calls.filter((c) => c !== 'GET /data/state')).toEqual([
            'POST /data/stints/start',
            'POST /data/stints/start',
            `POST /data/stints/${two.id}/stop`,
        ]);
        expect(store.pending.value).toBe(0);
        expect(server.stints.get(one.id)?.ended_at).toBe(two.started_at);
        expect(server.stints.get(two.id)?.ended_at).toBe(
            '2026-12-15T10:03:00Z',
        );
    });

    it('update, remove, restore and add do not reject', async () => {
        const { store, server } = setup();
        server.stints.set('a', stint());
        store.hydrate(server.state());
        server.online = false;

        const done = Promise.all([
            store.update('a', { title: 'Plan week', planned_minutes: 20 }),
            store.remove(stint()),
            store.restore(stint({ title: 'Back' })),
            store.add({
                title: 'Walk',
                tags: [],
                started_at: '2026-12-15T07:00:00Z',
                ended_at: '2026-12-15T07:30:00Z',
                planned_minutes: null,
            }),
        ]);
        await pass(100);
        await done;

        expect(store.running.value?.title).toBe('Back');
        expect(store.today.value.map((s) => s.title)).toEqual(['Back', 'Walk']);
        expect(store.pending.value).toBe(4);
    });

    it('survives a reload: the new page shows what waits and sends it', async () => {
        const storage = new MemoryStorage();
        const server = new FakeServer();
        const before = setup({ storage }, server);
        before.store.hydrate(server.state());
        server.online = false;
        before.store.start({ title: 'One' });
        await pass(100);

        server.online = true;
        const after = setup({ storage }, server);
        after.store.hydrate(server.state());

        expect(after.store.running.value?.title).toBe('One');

        await pass();

        expect(server.running()?.title).toBe('One');
        expect(after.store.pending.value).toBe(0);
    });
});

describe('hydrate', () => {
    it('lays what waits over the server state', async () => {
        const { store, server } = setup();
        store.hydrate(server.state());
        server.online = false;
        store.start({ title: 'Mine' });
        await pass(100);
        const seen = recordRunning(store);
        store.hydrate(state({ running: stint({ title: 'Theirs' }) }));

        expect(store.running.value?.title).toBe('Mine');
        expect(seen).toEqual(['Mine']);
    });

    it('a page made before the save was done does not take the stint away', async () => {
        const { store, server } = setup();
        store.hydrate(server.state());
        const seen = recordRunning(store);
        // The page is built, then the start is saved, then the page arrives.
        await pass(1_000);
        const page = server.state();
        store.start({ title: 'Mine' });
        await pass(500);

        expect(server.running()?.title).toBe('Mine');
        expect(store.pending.value).toBe(0);

        store.hydrate(page);

        expect(store.running.value?.title).toBe('Mine');

        await pass(5_000);

        expect(seen).toEqual([null, 'Mine']);
    });

    it('a page visit during the save changes nothing either', async () => {
        const { store, server } = setup();
        store.hydrate(server.state());
        const seen = recordRunning(store);
        store.start({ title: 'Mine' });
        await pass(30);
        store.hydrate(server.state());
        await pass(5_000);
        store.stop();
        await pass(30);
        store.hydrate(server.state());
        await pass(5_000);

        expect(seen).toEqual([null, 'Mine', null]);
    });

    it('a late answer does not bring a removed stint back', async () => {
        const { store, server } = setup();
        server.stints.set('a', stint());
        store.hydrate(server.state());
        const page = server.state();
        void store.remove(stint());
        await pass(500);
        store.hydrate(page);

        expect(store.running.value).toBeNull();
        expect(store.today.value).toEqual([]);
    });

    it('ignores an old page from the back button', async () => {
        const { store, server } = setup();
        const old = server.state();
        store.hydrate(old);
        await pass(60_000);
        server.stints.set('a', stint());
        store.hydrate(server.state());
        store.hydrate(old);

        expect(store.running.value?.id).toBe('a');
        expect(store.elapsed.value).toBe(3660);
    });

    it('takes over what another device did', async () => {
        const { store, server } = setup();
        store.hydrate(server.state());
        store.start({ title: 'Mine' });
        await pass(10_000);
        server.stints.clear();
        server.stints.set('b', stint({ id: 'b', title: 'Theirs' }));
        const asked = store.refresh();
        await pass();
        await asked;

        expect(store.running.value?.title).toBe('Theirs');
        expect(store.today.value).toHaveLength(1);
    });

    it('starts clean for another account', async () => {
        const { store, server, who } = setup();
        store.hydrate(server.state());
        server.online = false;
        store.start({ title: 'Mine' });
        await pass(100);
        who.id = 2;
        store.hydrate(state());

        expect(store.running.value).toBeNull();
        expect(store.pending.value).toBe(0);

        server.online = true;
        await pass(120_000);

        expect(server.stints.size).toBe(0);
    });
});

describe('the last one of yesterday', () => {
    const yesterday = stint({
        title: 'Read',
        started_at: '2026-12-14T23:30:00Z',
    });

    it('is kept when a start ends it, and can be changed', async () => {
        const { store, server } = setup();
        server.stints.set('a', yesterday);
        store.hydrate(server.state());
        expect(store.earlier.value).toBeNull();

        const started = store.start({ title: 'Walk' });
        const ended = { ...yesterday, ended_at: started.started_at };
        expect(store.today.value.map((s) => s.title)).toEqual(['Walk']);
        expect(store.earlier.value).toEqual(ended);
        await pass(5_000);
        expect(store.earlier.value).toEqual(ended);

        // Moved back without a connection, and back again.
        server.online = false;
        void store.update('a', { ended_at: '2026-12-15T09:50:00Z' });
        expect(store.earlier.value?.ended_at).toBe('2026-12-15T09:50:00Z');
        void store.update('a', { ended_at: started.started_at });
        expect(store.earlier.value).toEqual(ended);

        server.online = true;
        await pass(120_000);
        expect(store.earlier.value).toEqual(ended);
    });

    it('comes with the page, and goes when it is deleted or runs again', async () => {
        const { store, server } = setup();
        const ended = { ...yesterday, ended_at: '2026-12-15T00:10:00Z' };
        server.stints.set('a', ended);
        store.hydrate(server.state());
        expect(store.earlier.value).toEqual(ended);

        void store.remove(ended);
        expect(store.earlier.value).toBeNull();
        void store.restore({ ...ended, ended_at: null });
        expect(store.earlier.value).toBeNull();
        expect(store.running.value?.id).toBe('a');
        await pass(5_000);
    });

    it('is taken from today when midnight passes', async () => {
        vi.setSystemTime(Date.parse('2026-12-15T23:55:00Z'));
        const { store, server } = setup();
        store.hydrate(server.state());
        store.start({ title: 'Read' });
        await pass(60_000);
        const walk = store.start({ title: 'Walk' });
        await pass(10 * 60_000);

        expect(store.today.value).toEqual([]);
        expect(store.running.value?.title).toBe('Walk');
        expect(store.earlier.value).toMatchObject({
            title: 'Read',
            ended_at: walk.started_at,
        });
    });
});

describe('carry on', () => {
    const yesterday = stint({ started_at: '2026-12-14T23:30:00Z' });

    it('offline, also on what began before midnight', async () => {
        const { store, server } = setup();
        server.stints.set('a', yesterday);
        store.hydrate(server.state());
        server.online = false;
        store.stop();

        expect(store.running.value).toBeNull();

        await pass(60_000);
        void store.update('a', { ended_at: null });

        expect(store.running.value).toEqual(yesterday);
        expect(store.elapsed.value).toBe(10.5 * 3600 + 60);

        server.online = true;
        await pass(120_000);

        expect(store.pending.value).toBe(0);
        expect(server.running()).toEqual(yesterday);
        expect(store.running.value).toEqual(yesterday);
    });

    it('after undoing a start that had ended it', async () => {
        const { store, server } = setup();
        server.stints.set('a', yesterday);
        store.hydrate(server.state());
        server.online = false;
        const started = store.start({ title: 'Oops' });
        void store.remove(started);
        void store.update('a', { ended_at: null });

        expect(store.running.value).toEqual(yesterday);
        expect(store.today.value).toEqual([]);

        server.online = true;
        await pass(5_000);

        expect(server.running()).toEqual(yesterday);
        expect(server.stints.size).toBe(1);
    });

    it('takes the time off the day it began on again', () => {
        const before = state({ running: yesterday, known: [known()] });
        const ended_at = '2026-12-15T00:30:00Z';
        const after = applyChanges(
            before,
            [
                { do: 'stop', id: 'a', ended_at },
                {
                    do: 'update',
                    id: 'a',
                    patch: { ended_at: null, reopen_if_ended_at: ended_at },
                    before: { ...yesterday, ended_at },
                },
            ],
            NOW,
        );

        expect(after.running).toEqual(yesterday);
        expect(after.known[0]).toMatchObject({ goes: 0, recent: [] });
    });

    it('does not revive what another device stopped meanwhile', async () => {
        const { store, server } = setup();
        server.stints.set('a', stint());
        store.hydrate(server.state());
        store.stop();
        await pass();
        server.stints.set('a', stint({ ended_at: '2026-12-15T09:40:00Z' }));
        void store.update('a', { ended_at: null, title: 'Renamed' });
        await pass();

        expect(server.stints.get('a')).toMatchObject({
            title: 'Renamed',
            ended_at: '2026-12-15T09:40:00Z',
        });
        expect(store.running.value).toBeNull();
    });

    it('does not revive it either when the stop itself came second', async () => {
        const { store, server } = setup();
        server.stints.set('a', stint());
        store.hydrate(server.state());
        // Stopped on the phone at 9:40; this tab doesn't know and stops it at 10:00.
        server.stints.set('a', stint({ ended_at: '2026-12-15T09:40:00Z' }));
        store.stop();
        await pass();
        void store.update('a', { ended_at: null });
        await pass();

        expect(server.running()).toBeNull();
        expect(store.running.value).toBeNull();
    });

    it.each([
        ['at once', 0],
        ['after the answer', 1_000],
    ])('works on a clock a few seconds ahead, %s', async (_name, wait) => {
        const { store, server } = setup();
        server.skew = -3_000;
        server.stints.set('a', stint());
        store.hydrate(server.state());
        store.stop();
        await pass(wait);
        void store.update('a', { ended_at: null });
        await pass(5_000);

        expect(server.running()?.id).toBe('a');
        expect(store.running.value?.id).toBe('a');
    });

    it('still takes a change queued by an older version', async () => {
        const storage = new MemoryStorage();
        const change = { do: 'update', id: 'a', patch: { ended_at: null } };
        storage.setItem(
            'stint:outbox:1',
            JSON.stringify([{ key: 'k', tab: 't', change }]),
        );
        const { store, server } = setup({ storage });
        server.stints.set(
            'a',
            stint({ ...yesterday, ended_at: '2026-12-15T09:40:00Z' }),
        );
        // A later one, so that the page doesn't come with 'a'.
        server.stints.set(
            'b',
            stint({
                id: 'b',
                started_at: '2026-12-14T23:40:00Z',
                ended_at: '2026-12-14T23:50:00Z',
            }),
        );
        store.hydrate(server.state());

        expect(store.running.value).toBeNull();

        await pass();

        expect(server.running()?.id).toBe('a');
        expect(store.running.value?.id).toBe('a');
    });
});

describe('an open page', () => {
    const asked = (server: FakeServer) =>
        server.calls.filter((c) => c === 'GET /data/state').length;

    it('hears about another device, idle or not, with one question per 45 seconds', async () => {
        const { store, server, onError } = setup();
        store.hydrate(server.state());
        server.stints.set('a', stint());
        await pass(44_000);

        expect(asked(server)).toBe(0);

        await pass(2_000);

        expect(asked(server)).toBe(1);
        expect(store.running.value?.id).toBe('a');

        server.online = false;
        await pass(90_000);

        expect(asked(server)).toBe(3);
        expect(onError).not.toHaveBeenCalled();

        server.online = true;
        server.stints.clear();
        await pass(46_000);

        expect(store.running.value).toBeNull();
    });

    it('does not ask again while an answer is slow', async () => {
        const { store, server } = setup();
        store.hydrate(server.state());
        server.delay = 200_000;
        await pass(190_000);

        expect(asked(server)).toBe(1);
    });

    it('asks nothing while hidden, and at once when shown again', async () => {
        let visible = true;
        const { store, server } = setup({ visible: () => visible });
        store.hydrate(server.state());
        await pass(10_000);
        visible = false;
        await pass(600_000);
        store.wake();
        await pass(600_000);

        expect(asked(server)).toBe(0);

        visible = true;
        store.wake();
        await pass(46_000);

        expect(asked(server)).toBe(2);
    });

    it('starts a new day when idle over midnight, also offline', async () => {
        vi.setSystemTime('2026-12-15T23:30:00Z');
        const { store, server } = setup();
        server.stints.set('a', stint({ ended_at: '2026-12-15T09:30:00Z' }));
        store.hydrate(server.state());
        server.online = false;
        await pass(29 * 60_000);

        expect(store.today.value).toHaveLength(1);

        await pass(2 * 60_000);

        expect(store.today.value).toEqual([]);
    });
});

describe('a page from the back/forward cache', () => {
    it('asks at once and reads the clock anew', async () => {
        const { store, server } = setup();
        // The device ran two hours slow, and was put right while the page was frozen.
        server.skew = 7_200_000;
        store.hydrate(server.state());
        await pass(5_000);
        vi.setSystemTime(Date.now() + 7_200_000);
        server.skew = 0;
        server.stints.set(
            'b',
            stint({ id: 'b', started_at: toIso(Date.now() - 60_000) }),
        );
        store.thaw();
        await pass(100);

        expect(server.calls).toEqual(['GET /data/state']);
        expect(store.elapsed.value).toBe(60);
        expect(store.start({ title: 'Next' }).started_at).toBe(
            toIso(Date.now()),
        );
    });

    it('never lets an old page back-date a start, not even offline', async () => {
        const { store, server } = setup();
        const page = server.state();
        server.online = false;
        await pass(1_800_000);
        store.hydrate(page);

        expect(store.start({ title: 'Now' }).started_at).toBe(
            '2026-12-15T10:30:00Z',
        );
    });
});

describe('with no room for another tag', () => {
    const message =
        'You have 300 tags already, so garden wasn’t added. Remove a tag first, in Settings.';

    it('a start is saved without the new tag, and says so once', async () => {
        const { store, server, onError } = setup();
        server.tags = [{ id: 1, name: 'deep', color: 'plum' }];
        server.maxTags = 1;
        store.hydrate(server.state());
        store.start({ title: 'Weeding', tags: ['deep', 'garden'] });
        await pass();

        expect(store.running.value?.tags).toEqual(['deep']);
        expect(onError.mock.calls).toEqual([[message]]);
    });

    it('so does a change to an older one', async () => {
        const { store, server, onError } = setup();
        server.tags = [{ id: 1, name: 'deep', color: 'plum' }];
        server.maxTags = 1;
        server.stints.set('a', stint({ ended_at: '2026-12-15T09:30:00Z' }));
        store.hydrate(server.state());
        void store.update('a', { tags: ['garden'] });
        await pass();

        expect(server.stints.get('a')?.tags).toEqual([]);
        expect(onError.mock.calls).toEqual([[message]]);
    });
});

describe('refusals', () => {
    it('a refused start goes away again, with one message', async () => {
        const { store, server, onError } = setup();
        store.hydrate(server.state());
        server.refuse = (call) =>
            call.endsWith('/start') ? refusal(422, 'Give it a name.') : null;
        store.start({ title: 'Nope' });
        store.stop();
        await pass();

        expect(onError.mock.calls).toEqual([
            ["Nope wasn't saved. Give it a name."],
        ]);
        expect(store.today.value).toEqual([]);
        expect(store.pending.value).toBe(0);
    });

    it('reach whoever waits for an update, without a toast', async () => {
        const { store, server, onError } = setup();
        server.stints.set('a', stint());
        store.hydrate(server.state());
        server.refuse = (call) =>
            call.startsWith('PATCH') ? refusal(422, 'Too long.') : null;
        const error = store
            .update('a', { title: 'x' })
            .catch((e: unknown) => e);
        await pass();

        expect(await error).toMatchObject({ message: 'Too long.' });
        expect(store.running.value?.title).toBe('Write report');
        expect(onError).not.toHaveBeenCalled();
    });

    it('removing what is already gone is fine', async () => {
        const { store, server } = setup();
        store.hydrate(state({ running: stint(), today: [stint()] }));
        const removed = store.remove(stint());
        await pass();

        await expect(removed).resolves.toBeUndefined();
        expect(server.calls).toContain('DELETE /data/stints/a');
    });
});

describe('the clock', () => {
    it('ticks every second while something runs, and not otherwise', async () => {
        const { store, server } = setup();
        store.hydrate(server.state());
        await pass();

        // Only the one that looks at the server now and then.
        expect(vi.getTimerCount()).toBe(1);

        store.start({ title: 'One' });
        await pass(3_000);

        expect(store.elapsed.value).toBe(3);

        store.stop();
        await pass();

        expect(vi.getTimerCount()).toBe(1);
    });

    it.each([
        ['slow', 3_600_000],
        ['fast', -3_600_000],
    ])('is right on a device that is an hour %s', async (_name, skew) => {
        const { store, server } = setup();
        server.skew = skew;
        server.stints.set(
            'a',
            stint({ started_at: toIso(NOW + skew - 600_000) }),
        );
        store.hydrate(server.state());
        // A page alone can't prove that the device is ahead; the first answer does.
        await pass(2_000);

        // To the second, less the trip of the answer.
        expect([601, 602]).toContain(store.elapsed.value);

        const next = store.start({ title: 'Next' });
        const early = NOW + skew + 2_000 - Date.parse(next.started_at);

        expect([0, 1_000]).toContain(early);
        expect(store.elapsed.value).toBe(0);
    });

    it('is put right when the first page came from a cache', async () => {
        const { store, server } = setup();
        server.stints.set('a', stint());
        const page = server.state();
        await pass(1_800_000);
        store.hydrate(page);
        await pass();

        expect(store.elapsed.value).toBe(5_401);
    });

    it('is right at once after the tab slept', async () => {
        const { store, server } = setup();
        server.stints.set('a', stint());
        store.hydrate(server.state());
        // The clock moves on, but no timer ran.
        vi.setSystemTime(NOW + 7_200_000);
        store.wake();

        expect(store.elapsed.value).toBe(10_800);
    });

    it('leaves yesterday behind at midnight', async () => {
        vi.setSystemTime('2026-12-15T23:59:00Z');
        const { store, server } = setup();
        server.stints.set('a', stint({ started_at: '2026-12-15T23:50:00Z' }));
        store.hydrate(server.state());

        expect(store.today.value).toHaveLength(1);

        await pass(61_000);

        expect(store.today.value).toEqual([]);
        expect(store.running.value?.id).toBe('a');
        expect(store.elapsed.value).toBe(601);
    });
});

describe('coming back to the tab', () => {
    it('asks the server at most every 15 seconds', async () => {
        const { store, server } = setup();
        store.hydrate(server.state());
        const asked = () =>
            server.calls.filter((c) => c === 'GET /data/state').length;
        store.wake();
        await pass(14_000);
        store.wake();

        expect(asked()).toBe(0);

        await pass(1_000);
        store.wake();
        store.wake();
        await pass(100);

        expect(asked()).toBe(1);
    });

    it('asks nothing on the sign-in page, and reloads for another account', async () => {
        const storage = new MemoryStorage();
        const { store, server, who, onOtherUser } = setup({ storage });
        store.hydrate(server.state());
        who.id = null;
        await pass(60_000);
        store.wake();
        await pass();

        expect(server.calls).toEqual([]);

        who.id = 1;
        storage.setItem('stint:user', '2');
        store.wake();
        await store.refresh();

        expect(onOtherUser).toHaveBeenCalledOnce();
        expect(server.calls).toEqual([]);
    });

    it('sends the time zone once when it is another one', async () => {
        const { store, server } = setup({
            deviceTimezone: () => 'Europe/Prague',
        });
        store.hydrate(server.state());
        await pass();
        store.hydrate(server.state());
        await pass();

        expect(store.timezone.value).toBe('Europe/Prague');
        expect(
            server.calls.filter((c) => c === 'PUT /data/timezone'),
        ).toHaveLength(1);
    });
});

describe('what is known', () => {
    const go = (date: string, minutes: number) => ({
        date,
        seconds: minutes * 60,
    });

    it('has the new go right after a stop', () => {
        const { store } = setup();
        store.hydrate(
            state({
                running: stint(),
                today: [stint()],
                known: [
                    known({
                        goes: 2,
                        typical: 1500,
                        shortest: 1200,
                        longest: 1800,
                        recent: [go('2026-12-01', 20), go('2026-12-02', 30)],
                    }),
                ],
            }),
        );
        store.stop();

        expect(store.known.value[0]).toMatchObject({
            goes: 3,
            typical: 1800,
            shortest: 1200,
            longest: 3600,
            last_started_at: '2026-12-15T09:00:00Z',
        });
        expect(store.known.value[0].recent.at(-1)).toEqual(
            go('2026-12-15', 60),
        );
    });

    const finished = (id: string, from: string, to: string): Stint =>
        stint({
            id,
            started_at: `2026-12-15T${from}:00Z`,
            ended_at: `2026-12-15T${to}:00Z`,
        });

    it('adds up the stints of one day into one go', () => {
        const after = applyChanges(
            state({ known: [known()] }),
            [
                { do: 'add', stint: finished('1', '06:00', '06:20') },
                { do: 'add', stint: finished('2', '07:00', '07:15') },
            ],
            NOW,
        );

        expect(after.known[0]).toMatchObject({
            goes: 1,
            typical: 35 * 60,
            recent: [go('2026-12-15', 35)],
        });
    });

    it('doing the same change twice alters nothing', () => {
        const changes = [
            { do: 'start', stint: stint() },
            { do: 'stop', id: 'a', ended_at: '2026-12-15T09:40:00Z' },
            { do: 'update', id: 'a', patch: { title: 'Plan week' } },
        ] as const;
        const once = applyChanges(state({ known: [known()] }), changes, NOW);

        expect(applyChanges(once, changes, NOW)).toEqual(once);
        expect(once.known.map((t) => [t.title, t.goes])).toEqual([
            ['Plan week', 1],
        ]);
    });

    it('ignores goes under a minute, also when an edit makes one', () => {
        const before = state({
            known: [
                known({
                    goes: 1,
                    typical: 600,
                    recent: [go('2026-12-01', 10)],
                }),
            ],
        });
        const long = finished('1', '06:00', '06:20');
        const added = applyChanges(before, [{ do: 'add', stint: long }], NOW);

        expect(added.known[0]).toMatchObject({ goes: 2, typical: 900 });

        const cut = applyChanges(
            added,
            [
                {
                    do: 'update',
                    id: '1',
                    patch: { ended_at: '2026-12-15T06:00:30Z' },
                },
            ],
            NOW,
        );

        expect(cut.known[0]).toMatchObject({ goes: 1, typical: 600 });
    });

    it('counts a stint that crossed midnight on the day it began', () => {
        const late = stint({ started_at: '2026-12-14T23:30:00Z' });
        const after = applyChanges(
            state({ running: late, known: [known()] }),
            [{ do: 'stop', id: 'a', ended_at: '2026-12-15T00:30:00Z' }],
            NOW,
        );

        expect(after.running).toBeNull();
        expect(after.today).toEqual([]);
        expect(after.known[0]).toMatchObject({
            goes: 1,
            typical: 3600,
            recent: [go('2026-12-14', 60)],
        });
    });

    it('keeps the server’s median when older goes are not here', () => {
        const recent = Array.from({ length: 12 }, (_, i) =>
            go(`2026-11-${String(i + 10)}`, 10),
        );
        const after = applyChanges(
            state({
                known: [
                    known({
                        goes: 40,
                        typical: 1500,
                        shortest: 300,
                        longest: 4000,
                        recent,
                    }),
                ],
            }),
            [{ do: 'add', stint: finished('1', '06:00', '08:00') }],
            NOW,
        );

        expect(after.known[0]).toMatchObject({
            goes: 41,
            typical: 1500,
            shortest: 300,
            longest: 7200,
        });
        expect(after.known[0].recent).toHaveLength(12);
    });

    it('forgets a task that was started by mistake and removed', () => {
        const before = state({ known: [known()] });
        const oops = stint({ title: 'Asdf' });
        const started = applyChanges(
            before,
            [{ do: 'start', stint: oops }],
            NOW,
        );

        expect(started.known.map((t) => t.key)).toEqual([
            normalizeTitle('asdf'),
            'write report',
        ]);
        expect(
            applyChanges(started, [{ do: 'remove', stint: oops }], NOW).known,
        ).toEqual(before.known);
    });

    it('files a late offline start before what runs', () => {
        const now = stint({ id: 'b', started_at: '2026-12-15T09:30:00Z' });
        const after = applyChanges(
            state({ running: now, today: [now] }),
            [{ do: 'start', stint: stint() }],
            NOW,
        );

        expect(after.running?.id).toBe('b');
        expect(after.today.map((s) => [s.id, s.ended_at])).toEqual([
            ['b', null],
            ['a', '2026-12-15T09:30:00Z'],
        ]);
    });

    it('files several late changes as if they had come in order', () => {
        const laptop = stint({ id: 'l', started_at: '2026-12-15T09:30:00Z' });
        const start = (id: string, started_at: string) => ({
            do: 'start' as const,
            stint: stint({ id, started_at }),
        });
        const after = applyChanges(
            state({ running: laptop, today: [laptop] }),
            [
                start('a', '2026-12-15T08:00:00Z'),
                start('b', '2026-12-15T08:10:00Z'),
                { do: 'stop', id: 'b', ended_at: '2026-12-15T08:30:00Z' },
            ],
            NOW,
        );

        expect(after.running?.id).toBe('l');
        expect(after.today.map((s) => [s.id, s.ended_at])).toEqual([
            ['l', null],
            ['b', '2026-12-15T08:30:00Z'],
            ['a', '2026-12-15T08:10:00Z'],
        ]);
    });
});

describe('tags', () => {
    it('new ones get the least used colour now and their real id later', async () => {
        const { store, server } = setup();
        server.tags = [
            { id: 1, name: 'x', color: 'cobalt' },
            { id: 2, name: 'y', color: 'coral' },
        ];
        store.hydrate(server.state());
        store.start({ title: 'One', tags: ['new', 'also'] });

        expect(store.tags.value.map((t) => [t.name, t.color])).toEqual([
            ['also', 'teal'],
            ['new', 'plum'],
            ['x', 'cobalt'],
            ['y', 'coral'],
        ]);
        expect(store.tags.value.filter((t) => t.id < 0)).toHaveLength(2);

        await pass();

        expect(store.tags.value.every((t) => t.id > 0)).toBe(true);
    });

    it('colour by the first one that exists', () => {
        const { store } = setup();
        store.hydrate(
            state({
                tags: [
                    { id: 1, name: 'admin', color: 'moss' },
                    { id: 2, name: 'deep', color: 'rose' },
                ],
            }),
        );

        expect(store.colorOf(['deep', 'admin'])).toBe('moss');
        expect(store.colorOf(['aaa', 'deep'])).toBe('rose');
        expect(store.colorOf([])).toBe('cobalt');
    });

    it('a new name shows everywhere, also for a tag that is not saved yet', async () => {
        const { store, server } = setup();
        store.hydrate(server.state());
        store.start({ title: 'One', tags: ['work'] });
        const saving = store.saveTag(store.tags.value[0].id, {
            name: 'Client Work',
        });
        await pass();
        await saving;

        expect(store.running.value?.tags).toEqual(['client-work']);
        expect(store.tags.value.map((t) => t.name)).toEqual(['client-work']);
        expect(store.known.value.every((t) => !t.tags.includes('work'))).toBe(
            true,
        );

        const removing = store.removeTag(store.tags.value[0].id);
        await pass();
        await removing;

        expect(store.running.value?.tags).toEqual([]);
        expect(store.tags.value).toEqual([]);
    });

    it('cannot be changed offline', async () => {
        const { store, server } = setup();
        server.tags = [{ id: 1, name: 'x', color: 'cobalt' }];
        store.hydrate(server.state());
        server.online = false;
        const error = store
            .saveTag(1, { color: 'rose' })
            .catch((e: unknown) => e);
        await pass();

        expect(await error).toMatchObject({ kind: 'offline' });
        expect(store.tags.value[0].color).toBe('cobalt');
    });
});

describe('history', () => {
    it('is asked for after what waits is saved', async () => {
        const { store, server } = setup();
        store.hydrate(server.state());
        store.start({ title: 'One' });
        const page = store.history({ tag: 'a b', q: '', from: '2026-12-01' });
        await pass();

        expect((await page).stints.map((s) => s.title)).toEqual(['One']);
        expect(server.calls.slice(0, 2)).toEqual([
            'POST /data/stints/start',
            'GET /data/state',
        ]);
        expect(server.calls).toContain(
            'GET /data/stints?tag=a+b&from=2026-12-01',
        );
    });

    it('shows changes that could not be saved yet', async () => {
        const { store, server } = setup();
        server.stints.set('a', stint({ ended_at: '2026-12-15T09:30:00Z' }));
        server.stints.set(
            'b',
            stint({ id: 'b', ended_at: '2026-12-15T09:30:00Z' }),
        );
        store.hydrate(server.state());
        server.refuse = (call) =>
            call.startsWith('GET')
                ? null
                : new ApiError('server', 'Busy.', 503);
        void store.update('a', { title: 'Renamed' });
        void store.remove(stint({ id: 'b' }));
        const page = store.history({});
        await pass();

        expect((await page).stints.map((s) => s.title)).toEqual(['Renamed']);
    });
});

describe('two tabs', () => {
    function tabs() {
        const server = new FakeServer();
        const storage = new MemoryStorage();
        const ears: ((message: unknown) => void)[] = [];
        const channel = (): StoreDeps['channel'] => {
            const mine: ((message: unknown) => void)[] = [];

            return {
                post: (message) => {
                    const text = JSON.stringify(message);

                    for (const hear of ears.filter((e) => !mine.includes(e))) {
                        setTimeout(() => hear(JSON.parse(text)), 1);
                    }
                },
                listen: (hear) => {
                    ears.push(hear);
                    mine.push(hear);
                },
            };
        };
        let last = Promise.resolve();
        const lock: Lock = (_name, work) => (last = last.then(work));
        const one = setup({ storage, lock, channel: channel() }, server);
        const two = setup({ storage, lock, channel: channel() }, server);
        one.store.hydrate(server.state());
        two.store.hydrate(server.state());

        return { one, two, server };
    }

    it('show the same without asking the server twice, and nothing flickers', async () => {
        const { one, two, server } = tabs();
        const seen = recordRunning(two.store);
        one.store.start({ title: 'One', tags: ['deep'] });
        await pass(5);

        expect(two.store.running.value?.title).toBe('One');

        await pass(5_000);

        expect(seen).toEqual([null, 'One']);
        expect(two.store.pending.value).toBe(0);
        expect(two.store.tags.value[0].id).toBeGreaterThan(0);
        expect(
            server.calls.filter((c) => c === 'GET /data/state'),
        ).toHaveLength(1);

        two.store.stop();
        await pass(5_000);

        expect(one.store.running.value).toBeNull();
        expect(server.calls.filter((c) => c.startsWith('POST'))).toHaveLength(
            2,
        );
    });

    it('a refusal reaches the tab that asked', async () => {
        const { one, two, server } = tabs();
        server.refuse = (call) =>
            call.startsWith('POST') ? refusal(422, 'No.') : null;
        one.store.start({ title: 'One' });
        two.store.start({ title: 'Two' });
        await pass(5_000);

        expect(one.store.running.value).toBeNull();
        expect(two.store.running.value).toBeNull();
        expect(two.onError).toHaveBeenCalledWith("Two wasn't saved. No.");
    });
});

describe('newUuid', () => {
    it('works without https', () => {
        const id = newUuid({
            getRandomValues: (array) => crypto.getRandomValues(array),
        });

        expect(id).toMatch(
            /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        );
    });
});
