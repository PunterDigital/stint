<script setup lang="ts">
import { computed } from 'vue';
import { toneStyle } from '@/stint/colors';
import { useStint } from '@/stint/store';
import { formatDuration } from '@/stint/time';
import type { KnownTask } from '@/stint/types';

const props = defineProps<{ task: KnownTask; onTone?: boolean }>();

const { colorOf } = useStint();
const style = computed(() =>
    props.onTone ? undefined : toneStyle(colorOf(props.task.tags)),
);
</script>

<template>
    <span class="flex min-h-12 w-full items-center gap-3 px-3 py-1 text-left">
        <span
            class="h-5 w-2 shrink-0 rounded-[0.2rem]"
            :class="onTone ? 'bg-white/60' : 'bg-tone-text'"
            :style="style"
            aria-hidden="true"
        />
        <!-- One line each, until large text makes the row narrow (in em): then they wrap. -->
        <span class="@container min-w-0 flex-1">
            <span
                class="flex items-center gap-x-3 @max-[15em]:flex-col @max-[15em]:items-start"
            >
                <span
                    class="min-w-0 flex-1 truncate font-medium @max-[15em]:wrap-anywhere @max-[15em]:whitespace-normal"
                    >{{ task.title }}</span
                >
                <span
                    v-if="task.typical !== null"
                    class="shrink-0 text-sm tabular-nums"
                    :class="onTone ? 'text-white' : 'text-muted-foreground'"
                    ><span class="sr-only">, </span>usually
                    {{ formatDuration(task.typical) }}</span
                >
            </span>
        </span>
    </span>
</template>
