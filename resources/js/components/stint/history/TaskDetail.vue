<script setup lang="ts">
import { Link, router } from '@inertiajs/vue3';
import { computed, onMounted, ref } from 'vue';
import { urlFor } from '@/components/stint/history/filters';
import type { Filters } from '@/components/stint/history/filters';
import {
    adviseBox,
    boxRecord,
    shortDay,
} from '@/components/stint/history/stats';
import { useTimerActions } from '@/components/stint/useTimerActions';
import { Button } from '@/components/ui/button';
import { home } from '@/routes';
import { normalizeTitle } from '@/stint/match';
import { useStint } from '@/stint/store';
import { formatDuration, formatMinutes } from '@/stint/time';
import type { KnownTask, Stint } from '@/stint/types';

const props = defineProps<{
    task: KnownTask;
    filters: Filters;
    today: string;
}>();

const store = useStint();
const { begin } = useTimerActions();

const goes = computed(() => [...props.task.recent].reverse());
const longest = computed(() =>
    Math.max(60, ...props.task.recent.map((go) => go.seconds)),
);
const usualAt = computed(() =>
    props.task.typical === null
        ? null
        : Math.min(100, (props.task.typical / longest.value) * 100),
);

const advice = computed(() => adviseBox(props.task.recent));
const isRunning = computed(
    () =>
        store.running.value !== null &&
        normalizeTitle(store.running.value.title) === props.task.key,
);

function start() {
    if (!advice.value) {
        return;
    }

    begin({
        title: props.task.title,
        tags: [...props.task.tags],
        plannedMinutes: advice.value.minutes,
        source: 'web',
    });
    router.visit(home());
}

// How the boxes went isn't part of what the store knows, so look at the stints themselves.
const PAGES = 3;
const record = ref<{ boxed: number; fitted: number; all: boolean } | null>(
    null,
);

onMounted(async () => {
    const found: Stint[] = [];
    let cursor: string | null = null;

    try {
        for (let page = 0; page < PAGES; page++) {
            const answer = await store.history({
                q: props.task.title,
                ...(cursor !== null && { cursor }),
            });
            found.push(...answer.stints);
            cursor = answer.next_cursor;

            if (cursor === null) {
                break;
            }
        }
    } catch {
        // An extra: without a connection the rest still stands.
        return;
    }

    record.value = {
        ...boxRecord(
            found.filter(
                (stint) => normalizeTitle(stint.title) === props.task.key,
            ),
        ),
        all: cursor === null,
    };
});

const stintsUrl = computed(() =>
    urlFor({
        ...props.filters,
        view: 'days',
        range: 'all',
        tag: '',
        task: '',
        q: props.task.title,
    }),
);
</script>

<template>
    <div class="pt-2 pb-7" data-test="task-detail">
        <div
            v-if="goes.length > 0"
            class="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-4"
            role="table"
            :aria-label="`Goes at ${task.title}`"
        >
            <div role="row" class="sr-only">
                <span role="columnheader">Day</span>
                <span role="columnheader">Time taken</span>
            </div>
            <div class="col-start-2 h-6" aria-hidden="true">
                <div v-if="usualAt !== null" class="relative h-full">
                    <span
                        class="absolute bottom-1 text-xs whitespace-nowrap text-muted-foreground"
                        :class="usualAt > 50 ? '-translate-x-full' : ''"
                        :style="{ left: `${usualAt}%` }"
                        >usually {{ formatDuration(task.typical ?? 0) }}</span
                    >
                </div>
            </div>
            <div
                v-for="go in goes"
                :key="go.date"
                role="row"
                class="col-span-3 col-start-1 grid h-8 grid-cols-subgrid items-center"
            >
                <span
                    role="cell"
                    class="text-sm whitespace-nowrap text-muted-foreground tabular-nums"
                    >{{ shortDay(go.date, today) }}</span
                >
                <div
                    class="relative flex h-full items-center border-l border-input"
                    aria-hidden="true"
                >
                    <div
                        class="h-3 min-w-0.5 rounded-r-[4px] bg-tone-text"
                        :style="{ width: `${(go.seconds / longest) * 100}%` }"
                    />
                    <div
                        v-if="usualAt !== null"
                        class="absolute inset-y-0 w-0 border-l-[1.5px] border-dashed border-foreground"
                        :style="{ left: `${usualAt}%` }"
                    />
                </div>
                <span
                    role="cell"
                    class="text-right text-sm font-medium whitespace-nowrap tabular-nums"
                    >{{ formatDuration(go.seconds) }}</span
                >
            </div>
        </div>

        <p
            v-if="task.goes > goes.length && goes.length > 0"
            class="mt-2 text-sm text-muted-foreground"
        >
            The last {{ goes.length }} of {{ task.goes }} goes.
        </p>

        <div class="mt-5">
            <template v-if="advice">
                <p>
                    A box of {{ formatMinutes(advice.minutes) }} would have
                    fitted
                    {{
                        advice.covered === advice.of
                            ? `all of the last ${advice.of} goes`
                            : `${advice.covered} of the last ${advice.of} goes`
                    }}.
                </p>
                <p
                    v-if="record && record.boxed > 0"
                    class="mt-1 text-sm text-muted-foreground"
                    data-test="box-record"
                >
                    {{
                        record.boxed === 1
                            ? `You used a box once${record.all ? '' : ' lately'}, and the work ${record.fitted === 1 ? 'fitted' : 'ran over'}.`
                            : `${record.all ? 'You' : 'Lately you'} used a box ${record.boxed} times, and the work fitted ${record.fitted === 1 ? 'once' : record.fitted === 0 ? 'in none of them' : `${record.fitted} times`}.`
                    }}
                </p>
            </template>
            <p v-else class="text-muted-foreground">
                Not enough goes yet to suggest a box. It takes three.
            </p>

            <div class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
                <Button
                    v-if="advice && !isRunning"
                    class="h-auto min-h-11 max-w-full rounded-lg px-5 whitespace-normal"
                    data-test="start-with-box"
                    @click="start"
                >
                    Start with a box of {{ formatMinutes(advice.minutes) }}
                </Button>
                <Button
                    v-else-if="isRunning"
                    as-child
                    class="h-auto min-h-11 max-w-full rounded-lg px-5 whitespace-normal"
                >
                    <Link :href="home()">It's running: go to the timer</Link>
                </Button>
                <Button
                    as-child
                    variant="ghost"
                    class="h-11 rounded-lg px-4 text-muted-foreground"
                >
                    <Link :href="stintsUrl" data-test="task-stints"
                        >See its stints</Link
                    >
                </Button>
            </div>
            <p
                v-if="advice && !isRunning && store.running.value"
                class="mt-2 text-sm text-muted-foreground"
            >
                Starting this stops {{ store.running.value.title }}.
            </p>
        </div>
    </div>
</template>
