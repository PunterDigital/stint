<script setup lang="ts">
import { Mic, Square, X } from '@lucide/vue';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import ClockDigits from '@/components/stint/ClockDigits.vue';
import { latestUndo, UNDO_MS } from '@/components/stint/notify';
import { useTimerActions } from '@/components/stint/useTimerActions';
import { useVoice } from '@/components/stint/useVoice';
import { toneStyle } from '@/stint/colors';
import { formatClock } from '@/stint/time';
import { useStint } from '@/stint/store';

// The whole app in the mini window: its own Vue app, so nothing from Inertia works here.
const props = defineProps<{ view: Window }>();

const stint = useStint();
const { stop, begin } = useTimerActions();
const voice = useVoice();

const running = stint.running;
const last = computed(() => stint.known.value[0] ?? null);

const tone = computed(() =>
    toneStyle(stint.colorOf(running.value?.tags ?? [])),
);
const speaking = computed(() =>
    ['listening', 'finishing', 'error'].includes(voice.state.value),
);

// A browser slows the clock of a hidden tab down to once a minute, but never this window's.
const seconds = ref(stint.elapsed.value);
let timer = 0;
/** How far this device's clock is off. The store knows it from the server. */
let offset = 0;

/** The messages themselves are in the tab, where their time stands still while it's hidden. */
const undo = ref(latestUndo.value);

const ownSeconds = () =>
    running.value
        ? (Date.now() - Date.parse(running.value.started_at)) / 1000
        : 0;

function tick() {
    seconds.value = Math.max(0, Math.floor(ownSeconds() + offset));

    const latest = latestUndo.value;
    undo.value = latest && Date.now() - latest.at < UNDO_MS ? latest : null;
}

watch(latestUndo, tick);
watch(
    stint.elapsed,
    (shown) => {
        const off = shown - Math.floor(ownSeconds());
        offset = Math.abs(off) > 2 ? off : 0;
        tick();
    },
    { immediate: true },
);

const size = computed(() =>
    formatClock(seconds.value).length <= 5
        ? 'text-[min(33vw,46vh)]'
        : 'text-[min(24vw,46vh)]',
);

onMounted(() => {
    timer = props.view.setInterval(tick, 500);
});
onUnmounted(() => props.view.clearInterval(timer));
</script>

<template>
    <main
        class="flex h-screen flex-col gap-2 overflow-hidden p-3"
        :class="
            running ? 'bg-tone text-white' : 'bg-background text-foreground'
        "
        :style="tone"
    >
        <template v-if="speaking">
            <p
                class="min-h-0 flex-1 overflow-hidden font-display text-xl leading-tight font-semibold"
                aria-live="polite"
            >
                {{
                    voice.state.value === 'error'
                        ? voice.message.value
                        : voice.transcript.value || 'Listening…'
                }}
            </p>
            <button
                type="button"
                class="flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg font-semibold"
                :class="running ? 'bg-black/15' : 'bg-secondary'"
                @click="voice.cancel()"
            >
                <X class="size-4" aria-hidden="true" />
                {{ voice.state.value === 'error' ? 'Close' : 'Cancel' }}
            </button>
        </template>

        <template v-else>
            <p class="truncate text-base font-medium">
                {{ running?.title ?? 'Nothing running' }}
            </p>
            <ClockDigits
                v-if="running"
                :seconds="seconds"
                class="min-h-0 flex-1 items-center"
                :class="size"
            />
            <div v-else class="flex-1" />

            <div class="flex shrink-0 gap-2">
                <button
                    v-if="running"
                    type="button"
                    class="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-white font-semibold text-tone outline-offset-2 outline-white focus-visible:outline-2"
                    @click="stop()"
                >
                    <Square class="size-3.5 fill-current" aria-hidden="true" />
                    Stop
                </button>
                <button
                    v-else-if="last"
                    type="button"
                    class="h-11 min-w-0 flex-1 truncate rounded-lg bg-primary px-3 font-semibold text-primary-foreground outline-offset-2 outline-ring focus-visible:outline-2"
                    @click="begin({ title: last.title, tags: last.tags })"
                >
                    Start {{ last.title }}
                </button>
                <button
                    v-if="undo"
                    type="button"
                    class="h-11 shrink-0 rounded-lg px-3 font-medium outline-offset-2 focus-visible:outline-2"
                    :class="
                        running
                            ? 'bg-black/15 outline-white'
                            : 'bg-secondary outline-ring'
                    "
                    @click="undo.run()"
                >
                    {{ undo.label }}
                </button>
                <button
                    v-if="voice.supported()"
                    type="button"
                    class="grid h-11 w-12 shrink-0 place-items-center rounded-lg outline-offset-2 focus-visible:outline-2"
                    :class="
                        running
                            ? 'bg-black/15 outline-white'
                            : 'bg-secondary outline-ring'
                    "
                    :aria-label="
                        running
                            ? 'Say what you’re switching to'
                            : 'Say what you’re doing'
                    "
                    @click="voice.start()"
                >
                    <Mic class="size-5" aria-hidden="true" />
                </button>
            </div>
        </template>
    </main>
</template>
