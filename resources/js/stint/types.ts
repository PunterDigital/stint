import type { ComputedRef, Ref } from 'vue';

// The contract between server, store and screens. docs/SPEC.md explains the rules.
// Times are ISO 8601 UTC strings ("2026-12-15T09:12:00Z"); durations are seconds.

export type TagColor =
    | 'cobalt'
    | 'teal'
    | 'coral'
    | 'plum'
    | 'moss'
    | 'rose'
    | 'ochre'
    | 'slate';

export type Tag = { id: number; name: string; color: TagColor };

export type StintSource = 'web' | 'voice' | 'api';

export type Stint = {
    id: string;
    title: string;
    /** Tag names, alphabetical. Colours come from the tag list. */
    tags: string[];
    started_at: string;
    ended_at: string | null;
    planned_minutes: number | null;
    source: StintSource;
};

/** What the history knows about one task. A "go" is all its stints in one day. */
export type KnownTask = {
    key: string;
    title: string;
    tags: string[];
    goes: number;
    /** Median seconds per go; null until there is a finished go. */
    typical: number | null;
    shortest: number | null;
    longest: number | null;
    /** The last goes, oldest first, at most 12. */
    recent: { date: string; seconds: number }[];
    last_started_at: string;
};

export type StintState = {
    server_now: string;
    timezone: string;
    running: Stint | null;
    /** Finished and running stints that started today, newest first. */
    today: Stint[];
    /** The last finished stint that started before today: what ran up to a start after midnight. */
    earlier: Stint | null;
    tags: Tag[];
    /** Most recently used first, at most 200. */
    known: KnownTask[];
};

export type ParsedTask = {
    title: string;
    tags: string[];
    plannedMinutes: number | null;
};

export type StartInput = {
    title: string;
    tags?: string[];
    plannedMinutes?: number | null;
    source?: StintSource;
};

export type StintPatch = Partial<
    Pick<
        Stint,
        'title' | 'tags' | 'started_at' | 'ended_at' | 'planned_minutes'
    >
>;

export type NewStint = Pick<
    Stint,
    'title' | 'tags' | 'started_at' | 'planned_minutes'
> & { ended_at: string };

export type HistoryPage = { stints: Stint[]; next_cursor: string | null };

export type HistoryQuery = {
    /** Local days, inclusive: "2026-12-01". */
    from?: string;
    to?: string;
    tag?: string;
    q?: string;
    cursor?: string;
};

export type StintStore = {
    running: Readonly<Ref<Stint | null>>;
    today: Readonly<Ref<Stint[]>>;
    earlier: Readonly<Ref<Stint | null>>;
    tags: Readonly<Ref<Tag[]>>;
    known: Readonly<Ref<KnownTask[]>>;
    timezone: Readonly<Ref<string>>;
    /** Seconds the running stint has been going (0 when idle). Ticks once a second. */
    elapsed: ComputedRef<number>;
    /** Changes waiting for a connection. 0 means everything is saved. */
    pending: Readonly<Ref<number>>;

    /** Fill the store from a page's shared `stint` prop. Called by AppLayout. */
    hydrate: (state: StintState) => void;
    /** Ask the server again (another device may have started something). */
    refresh: () => Promise<void>;

    // These four change the screen at once and save in the background. They never reject
    // for a lost connection: the change waits in the outbox.
    start: (input: StartInput) => Stint;
    /** Stop the running stint, now or at an earlier moment. Returns what was stopped. */
    stop: (endedAt?: string) => Stint | null;
    update: (id: string, patch: StintPatch) => Promise<void>;
    remove: (stint: Stint) => Promise<void>;
    /** Put a removed stint back with the same id (the Undo button). */
    restore: (stint: Stint) => Promise<void>;

    /** Add something that was never timed. */
    add: (input: NewStint) => Promise<Stint>;
    history: (query: HistoryQuery) => Promise<HistoryPage>;
    colorOf: (tags: string[]) => TagColor;

    saveTag: (id: number, patch: Partial<Omit<Tag, 'id'>>) => Promise<void>;
    removeTag: (id: number) => Promise<void>;
};
