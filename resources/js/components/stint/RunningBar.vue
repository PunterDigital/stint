<script setup lang="ts">
import { Link } from '@inertiajs/vue3';
import { Square } from '@lucide/vue';
import ClockDigits from '@/components/stint/ClockDigits.vue';
import { useRunningWatch } from '@/components/stint/useRunningWatch';
import { useTimerActions } from '@/components/stint/useTimerActions';
import { home } from '@/routes';
import { useStint } from '@/stint/store';

// What runs, on every page but the timer. AppLayout sets the colour.
const { running, elapsed } = useStint();
const { stop } = useTimerActions();

useRunningWatch();
</script>

<template>
    <section
        v-if="running"
        aria-label="Running now"
        class="bg-tone text-white"
        data-test="running-bar"
    >
        <div
            class="mx-auto flex min-h-14 w-full max-w-3xl items-center gap-3 px-(--gutter)"
        >
            <Link
                :href="home()"
                class="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-3 rounded-md outline-offset-2 outline-white focus-visible:outline-2"
                data-test="running-bar-link"
            >
                <span
                    class="min-w-[min(100%,5em)] flex-1 truncate font-medium"
                    >{{ running.title }}</span
                >
                <ClockDigits :seconds="elapsed" class="shrink-0 text-2xl" />
            </Link>
            <button
                type="button"
                class="flex h-11 shrink-0 items-center gap-2 rounded-lg bg-white px-4 font-semibold text-tone outline-offset-2 outline-white focus-visible:outline-2"
                data-test="running-bar-stop"
                @click="stop()"
            >
                <Square class="size-3.5 fill-current" aria-hidden="true" />
                Stop
            </button>
        </div>
    </section>
</template>
