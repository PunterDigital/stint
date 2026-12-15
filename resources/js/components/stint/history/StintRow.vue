<script setup lang="ts">
import { computed } from 'vue';
import TagNames from '@/components/stint/history/TagNames.vue';
import { useStint } from '@/stint/store';
import { formatDuration, formatTime, stintSeconds } from '@/stint/time';
import type { Stint } from '@/stint/types';

const props = defineProps<{ stint: Stint; nowMs: number }>();
const emit = defineEmits<{ edit: [stint: Stint] }>();

const store = useStint();

const from = computed(() =>
    formatTime(props.stint.started_at, store.timezone.value),
);
const to = computed(() =>
    props.stint.ended_at
        ? formatTime(props.stint.ended_at, store.timezone.value)
        : 'now',
);
</script>

<template>
    <button
        type="button"
        class="-mx-3 grid min-h-14 w-[calc(100%+1.5rem)] grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 rounded-lg px-3 py-3 text-left transition-colors outline-none hover:bg-secondary/70 focus-visible:ring-[3px] focus-visible:ring-ring sm:grid-cols-[6.5rem_minmax(0,1fr)_auto]"
        data-test="stint-row"
        :data-running="stint.ended_at === null || undefined"
        @click="emit('edit', stint)"
    >
        <span class="sr-only">Edit </span>
        <span
            class="col-start-1 row-start-1 min-w-0 font-medium wrap-anywhere sm:col-start-2"
        >
            {{ stint.title }}
        </span>
        <span
            class="col-span-2 col-start-1 row-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 sm:contents"
        >
            <span
                class="text-sm whitespace-nowrap text-muted-foreground tabular-nums sm:col-start-1 sm:row-start-1"
            >
                {{ from }}–{{ to }}
            </span>
            <span
                v-if="stint.tags.length > 0"
                class="contents sm:col-start-2 sm:row-start-2 sm:flex sm:min-w-0 sm:flex-wrap sm:gap-x-3"
            >
                <TagNames :tags="stint.tags" />
            </span>
        </span>
        <span
            class="col-start-2 row-start-1 text-right font-semibold whitespace-nowrap tabular-nums sm:col-start-3"
        >
            {{ formatDuration(stintSeconds(stint, nowMs)) }}
        </span>
    </button>
</template>
