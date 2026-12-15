<script setup lang="ts">
import { computed } from 'vue';
import { formatClock, formatDuration } from '@/stint/time';

const props = defineProps<{ seconds: number }>();

// Its spoken name is in minutes and live is off, so a screen reader doesn't count seconds.
// The first digit changes least, so it takes its own width and lines up with the text.
const characters = computed(() => [...formatClock(props.seconds)]);
</script>

<template>
    <span
        role="timer"
        aria-live="off"
        :aria-label="formatDuration(seconds)"
        class="inline-flex clock whitespace-nowrap select-none"
        data-test="clock"
    >
        <span
            v-for="(character, index) in characters"
            :key="characters.length - index"
            aria-hidden="true"
            class="inline-block text-center"
            :class="
                character === ':' ? 'w-[0.27em]' : index > 0 && 'w-[0.63em]'
            "
            >{{ character }}</span
        >
    </span>
</template>
