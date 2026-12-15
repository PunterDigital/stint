<script setup lang="ts">
import { Mic } from '@lucide/vue';
import { computed } from 'vue';
import { useVoice } from '@/components/stint/useVoice';
import { useStint } from '@/stint/store';

defineProps<{ onTone?: boolean }>();

const voice = useVoice();
const { running } = useStint();

const label = computed(() =>
    running.value ? 'Say what you’re switching to' : 'Say what you’re doing',
);
</script>

<template>
    <button
        v-if="voice.supported()"
        type="button"
        class="flex shrink-0 items-center justify-center gap-3 font-display text-lg font-semibold outline-offset-3 transition-colors focus-visible:outline-3"
        :class="
            onTone
                ? 'bg-black/15 text-white outline-white hover:bg-black/25'
                : 'bg-primary text-primary-foreground outline-ring hover:bg-primary/90'
        "
        :aria-label="label"
        :title="`${label} (V)`"
        aria-keyshortcuts="v"
        data-test="mic"
        @click="voice.start()"
    >
        <Mic class="size-7 shrink-0" aria-hidden="true" />
        <slot />
    </button>
</template>
