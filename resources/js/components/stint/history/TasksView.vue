<script setup lang="ts">
import { Link } from '@inertiajs/vue3';
import { ChevronDown } from '@lucide/vue';
import { computed } from 'vue';
import type { Filters } from '@/components/stint/history/filters';
import GoBars from '@/components/stint/history/GoBars.vue';
import { BAR_TOP, formatRange } from '@/components/stint/history/stats';
import TagNames from '@/components/stint/history/TagNames.vue';
import TaskDetail from '@/components/stint/history/TaskDetail.vue';
import { useClock } from '@/components/stint/history/useClock';
import { Button } from '@/components/ui/button';
import { home } from '@/routes';
import { toneStyle } from '@/stint/colors';
import { suggestTasks } from '@/stint/match';
import { useStint } from '@/stint/store';
import { formatDuration } from '@/stint/time';
import type { KnownTask } from '@/stint/types';

const props = defineProps<{ filters: Filters }>();
const emit = defineEmits<{ open: [key: string]; clear: [] }>();

/** The store keeps this many, the ones used last. */
const MOST = 200;

const store = useStint();
const { today } = useClock();

const timed = computed(() =>
    store.known.value.filter((task) => task.typical !== null),
);

const tasks = computed(() => {
    const { q, tag, sort } = props.filters;
    const found = (
        q.trim() === '' ? timed.value : suggestTasks(timed.value, q, MOST)
    ).filter((task) => tag === '' || task.tags.includes(tag));
    const by: Record<typeof sort, (a: KnownTask, b: KnownTask) => number> = {
        recent: (a, b) =>
            Date.parse(b.last_started_at) - Date.parse(a.last_started_at),
        goes: (a, b) => b.goes - a.goes,
        longest: (a, b) => (b.typical ?? 0) - (a.typical ?? 0),
    };

    return found.sort((a, b) => by[sort](a, b) || by.recent(a, b));
});

const cut = computed(() =>
    tasks.value.some((task) =>
        task.recent.some((go) => go.seconds > (task.typical ?? 0) * BAR_TOP),
    ),
);
</script>

<template>
    <div v-if="tasks.length > 0">
        <p class="sr-only" role="status">
            {{ tasks.length }} {{ tasks.length === 1 ? 'task' : 'tasks' }}
        </p>
        <ul class="divide-y border-y">
            <li
                v-for="(task, index) in tasks"
                :key="task.key"
                :style="toneStyle(store.colorOf(task.tags))"
                data-test="task-row"
            >
                <h2>
                    <button
                        type="button"
                        class="group -mx-3 grid w-[calc(100%+1.5rem)] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-lg px-3 py-4 text-left font-normal transition-colors outline-none hover:bg-secondary/70 focus-visible:ring-[3px] focus-visible:ring-ring sm:grid-cols-[minmax(0,1fr)_auto_8.5rem_auto] sm:gap-x-6"
                        :aria-expanded="task.key === filters.task"
                        :aria-controls="`task-${index}`"
                        @click="
                            emit(
                                'open',
                                task.key === filters.task ? '' : task.key,
                            )
                        "
                    >
                        <span
                            class="row-span-2 min-w-0 self-start sm:row-span-1"
                        >
                            <span class="block font-medium wrap-anywhere">{{
                                task.title
                            }}</span>
                            <span
                                class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground"
                            >
                                <span
                                    v-if="task.goes > 1"
                                    class="whitespace-nowrap tabular-nums"
                                    ><span class="sr-only">, between </span
                                    >{{
                                        formatRange(
                                            task.shortest ?? 0,
                                            task.longest ?? 0,
                                        )
                                    }}</span
                                >
                                <span class="whitespace-nowrap">{{
                                    task.goes === 1
                                        ? '1 go'
                                        : `${task.goes} goes`
                                }}</span>
                                <TagNames :tags="task.tags" />
                            </span>
                        </span>
                        <span
                            class="text-right font-display text-2xl font-semibold tracking-tight whitespace-nowrap sm:order-2 sm:text-[1.75rem]"
                            data-test="task-usual"
                        >
                            <span class="sr-only">usually </span
                            >{{ formatDuration(task.typical ?? 0) }}
                        </span>
                        <GoBars
                            class="justify-self-end sm:order-1"
                            :task="task"
                            :today="today"
                        />
                        <ChevronDown
                            class="order-3 hidden size-4 text-muted-foreground transition-transform group-aria-expanded:rotate-180 sm:block"
                            aria-hidden="true"
                        />
                    </button>
                </h2>
                <div :id="`task-${index}`">
                    <TaskDetail
                        v-if="task.key === filters.task"
                        :task="task"
                        :filters="filters"
                        :today="today"
                    />
                </div>
            </li>
        </ul>

        <p class="mt-4 text-sm text-muted-foreground">
            A go is all the work on one thing in one day. The bars are the last
            goes against the usual time, the dashed line: twice as high took
            twice as long.<template v-if="cut">
                A bar with a gap goes on past the top.</template
            >
        </p>

        <p
            v-if="store.known.value.length >= MOST"
            class="mt-4 text-sm text-muted-foreground"
        >
            These are the {{ MOST }} things you did last.
        </p>
    </div>

    <div v-else class="py-12" data-test="tasks-empty">
        <template v-if="timed.length > 0">
            <p class="font-display text-xl font-semibold tracking-tight">
                Nothing matches
            </p>
            <p class="mt-1 text-muted-foreground">
                Try another word or another tag.
            </p>
            <Button
                variant="secondary"
                class="mt-5 h-11 rounded-lg px-5"
                @click="emit('clear')"
            >
                Show everything
            </Button>
        </template>
        <template v-else>
            <p class="font-display text-xl font-semibold tracking-tight">
                Time something once and you'll see how long it takes
            </p>
            <p class="mt-1 text-muted-foreground">
                Do it a few more times and the usual time gets reliable.
            </p>
            <Button as-child class="mt-5 h-11 rounded-lg px-5">
                <Link :href="home()">Go to the timer</Link>
            </Button>
        </template>
    </div>
</template>
