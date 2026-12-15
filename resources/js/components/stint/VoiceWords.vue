<script setup lang="ts">
import { computed } from 'vue';
import { useVoice } from '@/components/stint/useVoice';

defineProps<{ onTone?: boolean }>();

const { state, transcript, hearing, message } = useVoice();

const hint = computed(() => {
    switch (state.value) {
        case 'listening':
            return 'It starts by itself when you stop talking.';
        case 'finishing':
            return 'Starting…';
        default:
            return '';
    }
});
</script>

<template>
    <section class="pt-6 sm:pt-16" aria-label="Voice" data-test="voice">
        <p
            v-if="state === 'error'"
            role="alert"
            class="max-w-[22ch] font-display text-[clamp(1.5rem,6.6vw,2.5rem)] leading-tight font-semibold tracking-tight text-balance"
            data-test="voice-message"
        >
            {{ message }}
        </p>

        <template v-else>
            <!-- The same line you would type on. The block at the end is where you are. -->
            <p
                class="flex min-h-16 items-end border-b-2 pb-3 font-display text-[clamp(1.75rem,8vw,3.25rem)] leading-tight font-semibold tracking-tight sm:min-h-20"
                :class="onTone ? 'border-white' : 'border-primary'"
            >
                <span class="min-w-0 wrap-anywhere">
                    <span aria-live="polite" data-test="voice-words">{{
                        state === 'invited'
                            ? 'What are you doing?'
                            : transcript || 'Listening…'
                    }}</span>
                    <!-- Wide only while the browser really hears speech. -->
                    <span
                        v-if="state === 'listening'"
                        class="ml-[0.2em] inline-block h-[0.75em] rounded-[0.12em] transition-[width] duration-150"
                        :class="[
                            onTone ? 'bg-white' : 'bg-primary',
                            hearing ? 'w-[1.1em]' : 'w-[0.3em] animate-pulse',
                        ]"
                        aria-hidden="true"
                        :data-hearing="hearing"
                        data-test="voice-block"
                    />
                </span>
            </p>
            <p
                class="min-h-6 pt-4"
                :class="onTone ? 'text-white' : 'text-muted-foreground'"
            >
                {{ hint }}
            </p>
        </template>
    </section>
</template>
