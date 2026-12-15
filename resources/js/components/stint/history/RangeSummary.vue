<script setup lang="ts">
import { Download } from '@lucide/vue';
import { computed, ref } from 'vue';
import { RANGES } from '@/components/stint/history/filters';
import type { Filters } from '@/components/stint/history/filters';
import { dayInText } from '@/components/stint/history/stats';
import type { Day } from '@/components/stint/history/useHistoryList';
import { exportMethod as exportCsv } from '@/routes/history';
import { toneStyle } from '@/stint/colors';
import { useStint } from '@/stint/store';
import { formatDuration, stintSeconds } from '@/stint/time';
import type { HistoryQuery } from '@/stint/types';

const props = defineProps<{
    days: Day[];
    filters: Filters;
    query: HistoryQuery;
    today: string;
    /** Earlier stints exist that aren't in `days`. */
    hasMore: boolean;
    /** More than this page will ever load for one range. */
    cut: boolean;
}>();
const emit = defineEmits<{ tag: [name: string] }>();

const SHOWN = 4;

const store = useStint();
const all = ref(false);

const total = computed(
    () =>
        props.days.reduce((sum, day) => sum + day.seconds, 0) +
        (props.days.some((day) => day.running) ? store.elapsed.value : 0),
);

/** What the total is the total of. It never claims more than was added up. */
const label = computed(() => {
    const { range, tag } = props.filters;
    const onTag = tag === '' ? '' : ` on ${tag}`;
    const first = props.days.at(-1);

    if (!props.query.from && !props.query.to) {
        return props.hasMore && first
            ? `${onTag} since ${dayInText(first.day, props.today)}`.trim()
            : `in all${onTag}`;
    }

    const dates =
        range === 'custom' ? 'on these dates' : RANGES[range].toLowerCase();

    return `${dates}${onTag}${props.hasMore && !props.cut ? ', not all loaded yet' : ''}`;
});

/** Seconds per tag, longest first; '' is for stints with none. */
const split = computed(() => {
    const perTag = new Map<string, number>();

    for (const stint of props.days.flatMap((day) => day.stints)) {
        const seconds =
            stint.id === store.running.value?.id
                ? store.elapsed.value
                : stint.ended_at === null
                  ? 0
                  : stintSeconds(stint, 0);

        for (const name of stint.tags.length > 0 ? stint.tags : ['']) {
            perTag.set(name, (perTag.get(name) ?? 0) + seconds);
        }
    }

    return [...perTag]
        .map(([name, seconds]) => ({ name, seconds }))
        .sort((a, b) => b.seconds - a.seconds);
});
const shared = computed(() =>
    props.days.some((day) => day.stints.some((s) => s.tags.length > 1)),
);
const shown = computed(() =>
    // "1 more" takes the room of the one it hides.
    all.value || split.value.length <= SHOWN + 1
        ? split.value
        : split.value.slice(0, SHOWN),
);
</script>

<template>
    <section aria-label="Total" data-test="range-summary">
        <div class="flex items-center justify-between gap-4">
            <p class="min-w-0">
                <span
                    class="mr-2 font-display text-2xl font-semibold tracking-tight whitespace-nowrap"
                    data-test="range-total"
                    >{{ cut ? 'At least ' : ''
                    }}{{ formatDuration(total) }}</span
                >
                <span class="text-muted-foreground max-sm:block">{{
                    label
                }}</span>
            </p>
            <a
                :href="exportCsv.url({ query })"
                download
                class="-mr-2 flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring"
                data-test="export-csv"
            >
                <Download class="size-4" aria-hidden="true" />
                <span>Export<span class="max-sm:sr-only"> CSV</span></span>
            </a>
        </div>

        <p v-if="cut" class="text-sm text-muted-foreground">
            Only the latest 2,000 stints are counted. Pick fewer days for the
            full total.
        </p>

        <template v-if="filters.tag === '' && split.length > 1">
            <ul class="-mx-2 flex flex-wrap items-center" aria-label="By tag">
                <li v-for="{ name, seconds } in shown" :key="name">
                    <component
                        :is="name === '' ? 'span' : 'button'"
                        :type="name === '' ? undefined : 'button'"
                        :style="
                            name === ''
                                ? undefined
                                : toneStyle(store.colorOf([name]))
                        "
                        class="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring [button&]:hover:text-foreground"
                        @click="name !== '' && emit('tag', name)"
                    >
                        <span
                            class="h-3 w-1.5 rounded-full"
                            :class="name === '' ? 'bg-input' : 'bg-tone-text'"
                            aria-hidden="true"
                        />
                        <span>{{ name === '' ? 'no tag' : name }}</span>
                        <span class="font-medium text-foreground">{{
                            formatDuration(seconds)
                        }}</span>
                    </component>
                </li>
                <li v-if="shown.length < split.length">
                    <button
                        type="button"
                        class="min-h-11 rounded-lg px-2 text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring"
                        @click="all = true"
                    >
                        {{ split.length - SHOWN }} more
                    </button>
                </li>
            </ul>
            <p v-if="shared" class="text-xs text-muted-foreground">
                A stint with two tags counts for both.
            </p>
        </template>
    </section>
</template>
