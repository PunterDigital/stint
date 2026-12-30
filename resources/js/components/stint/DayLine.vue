<script setup lang="ts">
import { computed } from 'vue';
import { layoutDay } from '@/components/stint/dayLine';
import { toneStyle } from '@/stint/colors';
import { useStint } from '@/stint/store';
import { formatDuration, formatTime, stintSeconds } from '@/stint/time';
import type { Stint } from '@/stint/types';

const props = defineProps<{
    stints: Stint[];
    /** Local day, "2026-12-15". */
    day: string;
    /** Milliseconds. Draws the running stint up to here, and a mark for now. */
    now?: number;
    interactive?: boolean;
}>();

const emit = defineEmits<{ select: [stint: Stint] }>();

const { timezone, colorOf } = useStint();

const nowMs = computed(() => props.now ?? Date.now());
const layout = computed(() =>
    layoutDay(props.stints, props.day, timezone.value, nowMs.value),
);

function describe(stint: Stint): string {
    const from = formatTime(stint.started_at, timezone.value);
    const length = formatDuration(stintSeconds(stint, nowMs.value));

    return stint.ended_at === null
        ? `${stint.title}, since ${from}, ${length} so far`
        : `${stint.title}, ${from} to ${formatTime(stint.ended_at, timezone.value)}, ${length}`;
}

/** An hour near the right end stays on the line, also with large text on a phone. */
function labelLeft(left: number): string {
    return left > 94 ? `${left}%` : `min(${left}%, 100% - 5ch)`;
}

const summary = computed(() =>
    layout.value.blocks.length === 0
        ? 'Nothing timed'
        : layout.value.blocks.map(({ stint }) => describe(stint)).join('. '),
);
</script>

<template>
    <div class="select-none" data-test="day-line">
        <div
            class="relative h-11"
            :role="interactive ? 'group' : 'img'"
            :aria-label="interactive ? 'Timed that day' : summary"
        >
            <div
                class="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-input"
            />
            <div
                v-for="label in layout.labels"
                :key="label.left"
                class="absolute top-1/2 h-2.5 w-0.5 rounded-full bg-input"
                :class="{ '-translate-x-full': label.left > 94 }"
                :style="{ left: `${label.left}%` }"
            />
            <div
                v-if="layout.now !== null && now !== undefined"
                class="absolute top-1.5 bottom-1.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
                :style="{ left: `${layout.now}%` }"
                data-test="day-line-now"
            />
            <component
                :is="interactive ? 'button' : 'div'"
                v-for="block in layout.blocks"
                :key="block.stint.id"
                :type="interactive ? 'button' : undefined"
                :aria-label="interactive ? describe(block.stint) : undefined"
                :title="describe(block.stint)"
                class="absolute top-1/2 h-6 min-w-1.5 -translate-y-1/2 rounded-[0.3rem] bg-tone-text ring-1 ring-background"
                :class="
                    interactive &&
                    'transition-[height] after:absolute after:-inset-x-1 after:-inset-y-2.5 hover:h-8 focus-visible:z-10 focus-visible:h-8 focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none'
                "
                :style="{
                    ...toneStyle(colorOf(block.stint.tags)),
                    // Never past the right end, however short the block.
                    left: `min(${block.left}%, 100% - 0.375rem)`,
                    width: `${block.width}%`,
                }"
                :data-running="block.running || undefined"
                data-test="day-block"
                @click="interactive && emit('select', block.stint)"
            />
        </div>

        <div
            class="relative h-5 text-xs text-muted-foreground tabular-nums"
            aria-hidden="true"
        >
            <span
                v-for="(label, index) in layout.labels"
                :key="label.left"
                class="absolute top-0"
                :class="{
                    '-translate-x-full': label.left > 94,
                    // The last one is pulled in from the edge, onto its neighbour.
                    'max-sm:hidden': index === layout.labels.length - 2,
                }"
                :style="{ left: labelLeft(label.left) }"
                >{{ label.text }}</span
            >
        </div>
    </div>
</template>
