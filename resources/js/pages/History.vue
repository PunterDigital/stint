<script setup lang="ts">
import { Head } from '@inertiajs/vue3';
import { Plus } from '@lucide/vue';
import { nextTick, ref, useTemplateRef } from 'vue';
import DaysView from '@/components/stint/history/DaysView.vue';
import { urlFor, useFilters } from '@/components/stint/history/filters';
import HistoryFilters from '@/components/stint/history/HistoryFilters.vue';
import TasksView from '@/components/stint/history/TasksView.vue';
import { useClock } from '@/components/stint/history/useClock';
import StintEditor from '@/components/stint/StintEditor.vue';
import { Button } from '@/components/ui/button';
import type { Stint } from '@/stint/types';

const { filters, filtered, set, clear } = useFilters();
const { today } = useClock();

const views = [
    { view: 'days', title: 'Days' },
    { view: 'tasks', title: 'How long things take' },
] as const;

const editing = ref<Stint | null>(null);
const editorOpen = ref(false);
const heading = useTemplateRef<HTMLElement>('heading');

function edit(stint: Stint | null) {
    editing.value = stint;
    editorOpen.value = true;
}

/** The row that had the focus is gone, so give the keyboard a place to go on from. */
async function onRemoved() {
    await nextTick();
    setTimeout(() => {
        if (document.activeElement === document.body) {
            heading.value?.focus({ preventScroll: true });
        }
    }, 300);
}

function showView(event: MouseEvent, view: 'days' | 'tasks') {
    // A new tab or window is the browser's business.
    if (event.metaKey || event.ctrlKey || event.shiftKey) {
        return;
    }

    event.preventDefault();
    set({ view, task: '' });
}

/** Opening a task is a step you can go back from; closing it or opening another isn't one more. */
function openTask(task: string) {
    set({ task }, { replace: filters.value.task !== '' });
}
</script>

<template>
    <Head title="History" />

    <div class="pt-5 sm:pt-8">
        <div
            class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
        >
            <h1
                ref="heading"
                tabindex="-1"
                class="font-display text-3xl font-semibold tracking-tight outline-none"
            >
                History
            </h1>
            <Button
                variant="secondary"
                class="h-11 rounded-lg px-4"
                data-test="add-stint"
                @click="edit(null)"
            >
                <Plus class="size-4" aria-hidden="true" />
                Add by hand
            </Button>
        </div>

        <nav class="mt-4 flex gap-6 border-b" aria-label="History view">
            <a
                v-for="{ view, title } in views"
                :key="view"
                :href="urlFor({ ...filters, view, task: '' })"
                :aria-current="filters.view === view ? 'page' : undefined"
                class="relative flex min-h-12 items-center rounded-t-md font-medium text-muted-foreground transition-colors outline-none after:absolute after:inset-x-0 after:-bottom-[2px] after:h-[3px] after:rounded-full hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring aria-[current]:text-foreground aria-[current]:after:bg-foreground"
                :data-test="`view-${view}`"
                @click="showView($event, view)"
            >
                {{ title }}
            </a>
        </nav>

        <HistoryFilters
            class="mt-5"
            :filters="filters"
            :today="today"
            @change="set"
        />

        <div class="mt-6">
            <TasksView
                v-if="filters.view === 'tasks'"
                :filters="filters"
                @open="openTask"
                @clear="clear"
            />
            <DaysView
                v-else
                :filters="filters"
                :filtered="filtered"
                @edit="edit"
                @add="edit(null)"
                @tag="(tag) => set({ tag })"
                @clear="clear"
            />
        </div>
    </div>

    <StintEditor
        v-model:open="editorOpen"
        :stint="editing"
        @removed="onRemoved"
    />
</template>
