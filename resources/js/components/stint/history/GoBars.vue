<script setup lang="ts">
import { computed } from 'vue';
import { BAR_TOP, shortDay } from '@/components/stint/history/stats';
import { formatDuration } from '@/stint/time';
import type { KnownTask } from '@/stint/types';

// The last goes of one task, oldest first. The open task shows them with dates and times.
const props = defineProps<{ task: KnownTask; today: string }>();

const bars = computed(() =>
    props.task.recent.map((go) => {
        const height = go.seconds / ((props.task.typical ?? 60) * BAR_TOP);

        return {
            ...go,
            height: Math.min(1, height) * 100,
            cut: height > 1,
            text: `${shortDay(go.date, props.today)}: ${formatDuration(go.seconds)}`,
        };
    }),
);
</script>

<template>
    <div
        class="relative flex h-10 w-[94px] items-end justify-end gap-0.5 border-b border-input"
        aria-hidden="true"
    >
        <div
            v-for="(bar, index) in bars"
            :key="index"
            class="group flex h-full w-1.5 flex-col justify-end"
            :title="bar.text"
        >
            <template v-if="bar.cut">
                <div class="h-1 rounded-t-[2px] bg-tone-text" />
                <div class="h-0.5" />
                <div class="flex-1 bg-tone-text" />
            </template>
            <div
                v-else
                class="min-h-0.5 rounded-t-[2px] bg-tone-text group-hover:opacity-70"
                :style="{ height: `${bar.height}%` }"
            />
        </div>
        <div
            class="pointer-events-none absolute inset-x-0 h-0 border-t border-dashed border-foreground"
            :style="{ bottom: `${100 / BAR_TOP}%` }"
        />
    </div>
</template>
