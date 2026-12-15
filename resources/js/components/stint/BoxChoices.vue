<script setup lang="ts">
import { computed } from 'vue';
import { formatMinutes } from '@/stint/time';

const props = defineProps<{
    /** What this task usually takes, in seconds. */
    usual?: number | null;
    onTone?: boolean;
    /** What was tapped to get here already says what it is. */
    bare?: boolean;
}>();
const minutes = defineModel<number | null>({ required: true });

const usualMinutes = computed(() =>
    props.usual
        ? Math.min(720, Math.max(1, Math.round(props.usual / 60)))
        : null,
);

/** The four, the task's own time, and whatever was typed, shortest first. */
const choices = computed(() =>
    [
        ...new Set([
            15,
            25,
            45,
            60,
            ...(usualMinutes.value ? [usualMinutes.value] : []),
            ...(minutes.value ? [minutes.value] : []),
        ]),
    ].sort((a, b) => a - b),
);
</script>

<template>
    <div
        role="group"
        aria-label="Time box"
        class="flex flex-wrap items-center gap-2 text-sm"
    >
        <span v-if="!bare" aria-hidden="true">Time box</span>
        <button
            v-for="choice in choices"
            :key="choice"
            type="button"
            :aria-pressed="minutes === choice"
            :aria-label="
                formatMinutes(choice) +
                (choice === usualMinutes ? ', the usual time' : '')
            "
            class="relative h-9 min-w-10 rounded-lg px-2.5 font-medium tabular-nums outline-offset-2 transition-colors after:absolute after:-inset-x-1 after:-inset-y-1 focus-visible:outline-2"
            :class="
                onTone
                    ? [
                          'outline-white',
                          minutes === choice
                              ? 'bg-white text-tone'
                              : 'bg-black/15 text-white hover:bg-black/25',
                      ]
                    : [
                          'outline-ring',
                          minutes === choice
                              ? 'bg-foreground text-background'
                              : 'bg-secondary text-secondary-foreground hover:bg-input',
                      ]
            "
            :data-test="`box-${choice}`"
            @click="minutes = minutes === choice ? null : choice"
        >
            {{ choice
            }}<template v-if="choice === usualMinutes"> usual</template>
        </button>
        <span aria-hidden="true">min</span>
    </div>
</template>
