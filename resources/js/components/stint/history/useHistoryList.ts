import { usePage } from '@inertiajs/vue3';
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { ComputedRef, Ref } from 'vue';
import { changes, settleChanges } from '@/components/stint/history/changes';
import { normalizeTitle } from '@/stint/match';
import { useStint } from '@/stint/store';
import { localDay, stintSeconds, toIso } from '@/stint/time';
import type { HistoryQuery, Stint } from '@/stint/types';

export type Day = {
    day: string;
    stints: Stint[];
    /** Of the finished stints; add the running one's time while it runs. */
    seconds: number;
    running: boolean;
    /** Earlier stints of this day aren't loaded yet. */
    partial: boolean;
};

type Loaded = { query: HistoryQuery; stints: Stint[]; cursor: string | null };

/** 100 stints a page. A chosen range is loaded whole, up to this many pages. */
const MAX_PAGES = 20;

// Kept between visits: Back shows the same list at the same place, then checks for news.
const cache = new Map<string, Loaded>();

/** After a tag got another name or went away: it's in every list that was kept. */
export function forgetHistory(): void {
    cache.clear();
    changes.clear();
}

const newestFirst = (a: Stint, b: Stint): number =>
    Date.parse(b.started_at) - Date.parse(a.started_at) ||
    b.id.localeCompare(a.id);

export function useHistoryList(query: ComputedRef<HistoryQuery>): {
    days: ComputedRef<Day[]>;
    /** Nothing to show yet. */
    loading: ComputedRef<boolean>;
    /** The list on screen is for the filters before these. */
    stale: ComputedRef<boolean>;
    busy: Readonly<Ref<boolean>>;
    failed: Readonly<Ref<boolean>>;
    hasMore: ComputedRef<boolean>;
    /** Stopped at MAX_PAGES: there's more in this range than is counted. */
    cut: ComputedRef<boolean>;
    loadMore: () => Promise<void>;
    retry: () => void;
} {
    const store = useStint();
    const user = usePage().props.auth.user.id;
    const key = computed(() => `${user}:${JSON.stringify(query.value)}`);
    const bounded = computed(
        () => query.value.from !== undefined || query.value.to !== undefined,
    );

    const loaded = shallowRef<Loaded | null>(cache.get(key.value) ?? null);
    const shownKey = ref(loaded.value ? key.value : '');
    const busy = ref(false);
    const failed = ref(false);
    const pages = ref(0);
    let run = 0;

    function show(forKey: string, next: Loaded) {
        cache.set(forKey, next);
        loaded.value = next;
        shownKey.value = forKey;
    }

    async function fetchPage(
        asked: HistoryQuery,
        cursor: string | null,
    ): Promise<Omit<Loaded, 'query'>> {
        const askedAt = Date.now();
        const page = await store.history({
            ...asked,
            ...(cursor !== null && { cursor }),
        });

        if (store.pending.value === 0) {
            settleChanges(page.stints, askedAt);
        }

        return { stints: page.stints, cursor: page.next_cursor };
    }

    /** Runs `work` unless other filters were chosen in the meantime. */
    async function guarded(work: (current: () => boolean) => Promise<void>) {
        const mine = ++run;
        const current = (): boolean => mine === run;
        busy.value = true;
        failed.value = false;

        try {
            await work(current);
        } catch {
            if (current()) {
                failed.value = true;
            }
        } finally {
            if (current()) {
                busy.value = false;
            }
        }
    }

    const load = (): Promise<void> =>
        guarded(async (current) => {
            const forKey = key.value;
            const asked = query.value;
            const whole = bounded.value;
            const first = await fetchPage(asked, null);

            if (!current()) {
                return;
            }

            const known = cache.get(forKey);
            const oldest = first.stints.at(-1);
            let next: Loaded = { query: asked, ...first };

            if (known && first.cursor !== null && oldest) {
                // News is at the top; keep the pages that were loaded below it.
                const below = known.stints.filter(
                    (stint) => newestFirst(oldest, stint) < 0,
                );

                if (below.length > 0) {
                    next = {
                        query: asked,
                        stints: [...first.stints, ...below],
                        cursor: known.cursor,
                    };
                }
            }

            pages.value = Math.ceil(next.stints.length / 100);
            show(forKey, next);

            while (whole && next.cursor !== null && pages.value < MAX_PAGES) {
                next = await append(next, forKey, current);
            }
        });

    async function append(
        onto: Loaded,
        forKey: string,
        current: () => boolean,
    ): Promise<Loaded> {
        const page = await fetchPage(onto.query, onto.cursor);

        if (!current()) {
            return { ...onto, cursor: null };
        }

        const ids = new Set(onto.stints.map((stint) => stint.id));
        const next = {
            query: onto.query,
            stints: [
                ...onto.stints,
                ...page.stints.filter((stint) => !ids.has(stint.id)),
            ],
            cursor: page.cursor,
        };
        pages.value++;
        show(forKey, next);

        return next;
    }

    async function loadMore() {
        const onto = loaded.value;

        if (busy.value || !onto || onto.cursor === null) {
            return;
        }

        await guarded(async (current) => {
            await append(onto, shownKey.value, current);
        });
    }

    watch(
        key,
        () => {
            const known = cache.get(key.value);

            if (known) {
                show(key.value, known);
            }

            void load();
        },
        { immediate: true },
    );

    // Something stopped, was discarded or came in from another device: ask again once it's saved.
    let timer: ReturnType<typeof setTimeout> | undefined;
    watch(
        [
            () => store.running.value?.id,
            () => store.today.value.length,
            store.pending,
        ],
        () => {
            clearTimeout(timer);

            if (store.pending.value === 0) {
                timer = setTimeout(() => {
                    if (!busy.value) {
                        void load();
                    }
                }, 1000);
            }
        },
    );
    watch(store.running, (now, before) => {
        // One that started before today is in no other list once it has stopped.
        if (before && now?.id !== before.id && loaded.value) {
            loaded.value = {
                ...loaded.value,
                stints: loaded.value.stints.map((stint) =>
                    stint.id === before.id && stint.ended_at === null
                        ? { ...stint, ended_at: toIso(Date.now()) }
                        : stint,
                ),
            };
        }
    });
    onBeforeUnmount(() => {
        run++;
        clearTimeout(timer);
    });

    function matches(stint: Stint, asked: HistoryQuery): boolean {
        const day = localDay(stint.started_at, store.timezone.value);

        return (
            (asked.from === undefined || day >= asked.from) &&
            (asked.to === undefined || day <= asked.to) &&
            (asked.tag === undefined || stint.tags.includes(asked.tag)) &&
            (asked.q === undefined ||
                stint.title.toLowerCase().includes(asked.q.toLowerCase()) ||
                normalizeTitle(stint.title).includes(normalizeTitle(asked.q)))
        );
    }

    const stints = computed(() => {
        if (!loaded.value) {
            return [];
        }

        const { query: asked, stints: fromServer, cursor } = loaded.value;
        const all = new Map(fromServer.map((stint) => [stint.id, stint]));
        const oldest = cursor === null ? undefined : fromServer.at(-1);
        const put = (stint: Stint): void => {
            // Older than what's loaded: it comes with its own page.
            const below = oldest && newestFirst(oldest, stint) < 0;

            if (matches(stint, asked) && !below) {
                all.set(stint.id, stint);
            } else {
                all.delete(stint.id);
            }
        };

        for (const [id, { stint }] of changes) {
            if (stint) {
                put(stint);
            } else {
                all.delete(id);
            }
        }

        // The store is the newest truth there is, also without a connection.
        store.today.value.forEach(put);

        if (store.earlier.value) {
            put(store.earlier.value);
        }

        if (store.running.value) {
            put(store.running.value);
        }

        return [...all.values()].sort(newestFirst);
    });

    const days = computed<Day[]>(() => {
        const groups: Day[] = [];

        for (const stint of stints.value) {
            const day = localDay(stint.started_at, store.timezone.value);
            let group = groups.at(-1);

            if (group?.day !== day) {
                group = {
                    day,
                    stints: [],
                    seconds: 0,
                    running: false,
                    partial: false,
                };
                groups.push(group);
            }

            group.stints.push(stint);

            if (stint.id === store.running.value?.id) {
                group.running = true;
            } else if (stint.ended_at !== null) {
                group.seconds += stintSeconds(stint, 0);
            }
        }

        const last = groups.at(-1);

        if (last && loaded.value?.cursor) {
            last.partial = true;
        }

        return groups;
    });

    return {
        days,
        loading: computed(() => loaded.value === null && !failed.value),
        stale: computed(
            () => loaded.value !== null && shownKey.value !== key.value,
        ),
        busy,
        failed,
        hasMore: computed(() => Boolean(loaded.value?.cursor)),
        cut: computed(
            () =>
                bounded.value &&
                Boolean(loaded.value?.cursor) &&
                pages.value >= MAX_PAGES,
        ),
        loadMore,
        retry: () => void load(),
    };
}
