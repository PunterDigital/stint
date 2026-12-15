<script setup lang="ts">
import { Link } from '@inertiajs/vue3';
import { useIntersectionObserver } from '@vueuse/core';
import { computed, ref, useTemplateRef, watch } from 'vue';
import DayLine from '@/components/stint/DayLine.vue';
import { toQuery } from '@/components/stint/history/filters';
import type { Filters } from '@/components/stint/history/filters';
import RangeSummary from '@/components/stint/history/RangeSummary.vue';
import StintRow from '@/components/stint/history/StintRow.vue';
import { useClock } from '@/components/stint/history/useClock';
import { useHistoryList } from '@/components/stint/history/useHistoryList';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { home } from '@/routes';
import { useStint } from '@/stint/store';
import { formatDay, formatDuration } from '@/stint/time';
import type { Stint } from '@/stint/types';

const props = defineProps<{ filters: Filters; filtered: boolean }>();
const emit = defineEmits<{
    edit: [stint: Stint];
    add: [];
    tag: [name: string];
    clear: [];
}>();

const store = useStint();
const { nowMs, today } = useClock();

// Compared as text, so a new object with the same dates doesn't load again.
const queryText = computed(() =>
    JSON.stringify(toQuery(props.filters, today.value)),
);
const query = computed<ReturnType<typeof toQuery>>(() =>
    JSON.parse(queryText.value),
);

const { days, loading, stale, busy, failed, hasMore, cut, loadMore, retry } =
    useHistoryList(query);

/** A day that isn't whole yet waits for its next page, unless it's all there is. */
const whole = computed(() =>
    days.value.length > 1
        ? days.value.filter((day) => !day.partial)
        : days.value,
);

// Draw a few weeks at a time, and as many again after Back.
const STEP = 14;
const drawn = ref(drawnBefore.get(queryText.value) ?? STEP);
watch(queryText, (text) => (drawn.value = drawnBefore.get(text) ?? STEP));
watch(drawn, (count) => drawnBefore.set(queryText.value, count));

const visible = computed(() => whole.value.slice(0, drawn.value));
const more = computed(
    () => whole.value.length > drawn.value || (hasMore.value && !cut.value),
);

function loadEarlier() {
    if (whole.value.length <= drawn.value) {
        void loadMore();
    }

    drawn.value += STEP;
}

const end = useTemplateRef<HTMLElement>('end');
const nearEnd = ref(false);
useIntersectionObserver(
    end,
    ([entry]) => (nearEnd.value = entry?.isIntersecting ?? false),
    { rootMargin: '800px 0px' },
);
watch(
    [nearEnd, busy, () => visible.value.length],
    () => {
        if (nearEnd.value && !busy.value && !failed.value && more.value) {
            loadEarlier();
        }
    },
    { flush: 'post' },
);

const count = computed(() =>
    whole.value.reduce((sum, day) => sum + day.stints.length, 0),
);
</script>

<script lang="ts">
const drawnBefore = new Map<string, number>();
</script>

<template>
    <div>
        <div v-if="loading" aria-busy="true" data-test="history-loading">
            <span class="sr-only" role="status">Loading your history</span>
            <Skeleton class="mt-1 h-9 w-48 bg-secondary" />
            <div v-for="group in 2" :key="group" class="mt-10">
                <Skeleton class="h-7 w-32 bg-secondary" />
                <Skeleton class="mt-5 mb-7 h-6 bg-secondary" />
                <div
                    v-for="row in 3"
                    :key="row"
                    class="flex h-16 items-center border-t"
                >
                    <Skeleton class="h-5 w-2/3 bg-secondary" />
                </div>
            </div>
        </div>

        <div
            v-else-if="failed && (days.length === 0 || stale)"
            role="alert"
            class="py-12"
            data-test="history-error"
        >
            <p class="font-display text-xl font-semibold tracking-tight">
                Your history didn't load
            </p>
            <p class="mt-1 text-muted-foreground">
                Check your connection. Nothing is lost.
            </p>
            <Button class="mt-5 h-11 rounded-lg px-5" @click="retry">
                Try again
            </Button>
        </div>

        <div
            v-else
            class="transition-opacity"
            :class="{ 'opacity-50': stale }"
            :aria-busy="stale"
        >
            <template v-if="whole.length > 0">
                <p class="sr-only" role="status">
                    {{ count }} {{ count === 1 ? 'stint' : 'stints' }}
                </p>
                <RangeSummary
                    :days="whole"
                    :filters="filters"
                    :query="query"
                    :today="today"
                    :has-more="hasMore"
                    :cut="cut"
                    @tag="(name) => emit('tag', name)"
                />

                <section
                    v-for="group in visible"
                    :key="group.day"
                    class="mt-10"
                    :aria-labelledby="`day-${group.day}`"
                    data-test="history-day"
                    :data-day="group.day"
                >
                    <div
                        class="flex flex-wrap items-baseline justify-between gap-x-4"
                    >
                        <h2
                            :id="`day-${group.day}`"
                            class="font-display text-xl font-semibold tracking-tight"
                        >
                            {{ formatDay(group.day, today) }}
                        </h2>
                        <p
                            class="font-display text-xl font-semibold tracking-tight whitespace-nowrap"
                            data-test="day-total"
                        >
                            <span class="sr-only">Total </span
                            >{{
                                formatDuration(
                                    group.seconds +
                                        (group.running
                                            ? store.elapsed.value
                                            : 0),
                                )
                            }}
                        </p>
                    </div>
                    <!-- The rows below say the same in words, one by one. -->
                    <DayLine
                        class="mt-1"
                        aria-hidden="true"
                        :stints="group.stints"
                        :day="group.day"
                        :now="group.day === today ? nowMs : undefined"
                    />
                    <ul class="mt-3 divide-y border-t">
                        <li v-for="stint in group.stints" :key="stint.id">
                            <StintRow
                                :stint="stint"
                                :now-ms="nowMs"
                                @edit="(which) => emit('edit', which)"
                            />
                        </li>
                    </ul>
                </section>
            </template>

            <div
                v-else-if="!stale && !busy"
                class="py-12"
                data-test="history-empty"
            >
                <template v-if="filtered">
                    <p
                        class="font-display text-xl font-semibold tracking-tight"
                    >
                        No stints match
                    </p>
                    <p class="mt-1 text-muted-foreground">
                        Try other dates or another tag.
                    </p>
                    <Button
                        variant="secondary"
                        class="mt-5 h-11 rounded-lg px-5"
                        data-test="history-clear"
                        @click="emit('clear')"
                    >
                        Show everything
                    </Button>
                </template>
                <template v-else>
                    <p
                        class="font-display text-xl font-semibold tracking-tight"
                    >
                        Your first stint will show up here
                    </p>
                    <p class="mt-1 text-muted-foreground">
                        Start the timer, or add something you did earlier.
                    </p>
                    <div class="mt-5 flex flex-wrap gap-3">
                        <Button as-child class="h-11 rounded-lg px-5">
                            <Link :href="home()">Go to the timer</Link>
                        </Button>
                        <Button
                            variant="secondary"
                            class="h-11 rounded-lg px-5"
                            @click="emit('add')"
                        >
                            Add by hand
                        </Button>
                    </div>
                </template>
            </div>

            <div ref="end" class="mt-8 flex justify-center">
                <div v-if="failed" role="alert" class="text-center">
                    <p class="text-sm text-muted-foreground">
                        This may not be up to date.
                    </p>
                    <Button
                        variant="ghost"
                        class="mt-1 h-11 rounded-lg px-5"
                        @click="retry"
                    >
                        Try again
                    </Button>
                </div>
                <Button
                    v-else-if="more"
                    variant="ghost"
                    class="h-11 rounded-lg px-5 text-muted-foreground"
                    :aria-disabled="busy"
                    data-test="load-earlier"
                    @click="loadEarlier"
                >
                    {{ busy ? 'Loading…' : 'Load earlier' }}
                </Button>
            </div>
        </div>
    </div>
</template>
