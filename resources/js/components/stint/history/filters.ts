import { router, usePage } from '@inertiajs/vue3';
import { computed } from 'vue';
import type { ComputedRef } from 'vue';
import { index as history } from '@/routes/history';
import { addDays } from '@/stint/time';
import type { HistoryQuery } from '@/stint/types';

// The address holds the view and the filters, so Back, a reload and a bookmark all work.

export const RANGES = {
    all: 'All time',
    week: 'This week',
    'last-week': 'Last week',
    month: 'This month',
    custom: 'Custom dates',
} as const;

export const SORTS = {
    recent: 'Most recent',
    goes: 'Most goes',
    longest: 'Takes longest',
} as const;

export type Range = keyof typeof RANGES;
export type Sort = keyof typeof SORTS;

export type Filters = {
    view: 'days' | 'tasks';
    range: Range;
    from: string;
    to: string;
    tag: string;
    q: string;
    sort: Sort;
    /** Key of the task that's open in the tasks view. */
    task: string;
};

const EMPTY: Filters = {
    view: 'days',
    range: 'all',
    from: '',
    to: '',
    tag: '',
    q: '',
    sort: 'recent',
    task: '',
};

const isDay = (value: string): boolean =>
    /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value));

function parse(url: string): Filters {
    const query = new URLSearchParams(url.split('#')[0].split('?')[1] ?? '');
    const get = (key: string): string => query.get(key) ?? '';
    const range = get('range');
    const sort = get('sort');

    return {
        view: get('view') === 'tasks' ? 'tasks' : 'days',
        range: Object.hasOwn(RANGES, range) ? (range as Range) : 'all',
        from: isDay(get('from')) ? get('from') : '',
        to: isDay(get('to')) ? get('to') : '',
        tag: get('tag'),
        q: get('q'),
        sort: Object.hasOwn(SORTS, sort) ? (sort as Sort) : 'recent',
        task: get('task'),
    };
}

/** The address for these filters, without what's at its default. */
export function urlFor(filters: Filters): string {
    const query: Record<string, string> = {};

    for (const key of Object.keys(EMPTY) as (keyof Filters)[]) {
        const dates = key === 'from' || key === 'to';

        if (
            filters[key] !== EMPTY[key] &&
            (!dates || filters.range === 'custom')
        ) {
            query[key] = filters[key];
        }
    }

    return history.url({ query });
}

/** What to ask the server for. Weeks start on Monday. */
export function toQuery(filters: Filters, today: string): HistoryQuery {
    const monday = addDays(
        today,
        -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7),
    );
    const days: Record<Range, [string, string]> = {
        all: ['', ''],
        week: [monday, addDays(monday, 6)],
        'last-week': [addDays(monday, -7), addDays(monday, -1)],
        month: [`${today.slice(0, 8)}01`, today],
        custom:
            // Filled in the wrong way round still means the days in between.
            filters.from && filters.to && filters.from > filters.to
                ? [filters.to, filters.from]
                : [filters.from, filters.to],
    };
    const [from, to] = days[filters.range];

    return {
        ...(from && { from }),
        ...(to && { to }),
        ...(filters.tag && { tag: filters.tag }),
        ...(filters.q.trim() && { q: filters.q.trim() }),
    };
}

export function useFilters(): {
    filters: ComputedRef<Filters>;
    filtered: ComputedRef<boolean>;
    set: (patch: Partial<Filters>, options?: { replace?: boolean }) => void;
    clear: () => void;
} {
    const page = usePage();
    const filters = computed(() => parse(page.url));

    // `replace` is for typing: one step back leaves the search, not its last letter.
    const set = (
        patch: Partial<Filters>,
        { replace = false }: { replace?: boolean } = {},
    ): void => {
        const visit = {
            url: urlFor({ ...filters.value, ...patch }),
            preserveScroll: true,
            preserveState: true,
        };

        if (visit.url === page.url) {
            return;
        }

        if (replace) {
            router.replace(visit);
        } else {
            router.push(visit);
        }
    };

    return {
        filters,
        filtered: computed(
            () =>
                filters.value.tag !== '' ||
                filters.value.q.trim() !== '' ||
                (filters.value.view === 'days' &&
                    filters.value.range !== 'all'),
        ),
        set,
        clear: () => set({ tag: '', q: '', range: 'all', from: '', to: '' }),
    };
}
