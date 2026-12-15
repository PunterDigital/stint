<script setup lang="ts">
import { computed } from 'vue';
import { minutesLeft, progressOf } from '@/components/stint/progress';
import { formatDuration, formatMinutes } from '@/stint/time';

// How far along, as a block on a line. Text first: the line only shows what it says.
const props = defineProps<{
    elapsed: number;
    /** Planned minutes. */
    box: number | null;
    /** Seconds this task usually takes. */
    usual: number | null;
    /** Set when the usual time is a similar task's. */
    usualOf: string | null;
}>();

const target = computed(() => (props.box ? props.box * 60 : props.usual));
const progress = computed(
    () =>
        target.value &&
        progressOf(props.elapsed, target.value, props.box ? props.usual : null),
);

const status = computed(() => {
    if (!target.value) {
        return null;
    }

    const left = minutesLeft(props.elapsed, target.value);

    if (props.elapsed < target.value) {
        return props.box
            ? `${formatMinutes(left)} left`
            : `About ${formatMinutes(left)} to go`;
    }

    const over = Math.floor((props.elapsed - target.value) / 60);

    if (over === 0) {
        return props.box ? 'Time’s up' : 'As long as usual';
    }

    return props.box
        ? `${formatMinutes(over)} over`
        : `${formatMinutes(over)} longer than usual`;
});

const detail = computed(() => {
    const usual =
        props.usual === null
            ? null
            : props.usualOf
              ? `${props.usualOf} usually takes ${formatDuration(props.usual)}`
              : `Usually ${formatDuration(props.usual)}`;

    return [props.box && `${formatMinutes(props.box)} time box`, usual]
        .filter(Boolean)
        .join('. ');
});
</script>

<template>
    <div data-test="progress">
        <div
            v-if="progress"
            class="relative h-9"
            aria-hidden="true"
            data-test="progress-line"
        >
            <div
                class="absolute top-1/2 left-0 h-0.5 -translate-y-1/2 rounded-full bg-white/60"
                :style="{ width: `${progress.end}%` }"
            />
            <div
                v-if="progress.usual !== null"
                class="absolute top-1/2 h-4 w-0.5 -translate-1/2 rounded-full bg-white/80"
                :style="{ left: `${progress.usual}%` }"
            />
            <div
                class="absolute top-1/2 left-0 h-5 min-w-1.5 -translate-y-1/2 rounded-l-md bg-white"
                :class="{ 'rounded-r-md': progress.over === 0 }"
                :style="{ width: `${progress.block}%` }"
            />
            <!-- Past the end: an outline, so "extra" looks different from "planned". -->
            <div
                v-if="progress.over > 0"
                class="absolute top-1/2 h-5 -translate-y-1/2 rounded-r-md border-2 border-l-0 border-white bg-black/15"
                :style="{
                    left: `${progress.end}%`,
                    width: `${progress.over}%`,
                }"
                data-test="progress-over"
            />
            <div
                class="absolute inset-y-0 w-1 -translate-x-1/2 rounded-full bg-white"
                :style="{ left: `${progress.end}%` }"
            />
        </div>

        <p
            v-if="status"
            class="mt-2 font-display text-2xl font-semibold tracking-tight sm:text-3xl"
            data-test="progress-status"
        >
            {{ status }}
        </p>
        <p class="mt-1" data-test="progress-detail">
            {{ detail || 'First time, so there’s no usual time yet' }}
        </p>
    </div>
</template>
