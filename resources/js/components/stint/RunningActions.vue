<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue';
import BoxChoices from '@/components/stint/BoxChoices.vue';
import { startedAtTime } from '@/components/stint/clockTime';
import TimeForm from '@/components/stint/TimeForm.vue';
import { useNotificationOffer } from '@/components/stint/useRunningWatch';
import { useTimerActions } from '@/components/stint/useTimerActions';
import { findKnown } from '@/stint/match';
import { miniWindow } from '@/stint/miniWindow';
import { useStint } from '@/stint/store';
import { formatTime, toIso } from '@/stint/time';
import type { Stint } from '@/stint/types';

// What you might want once while it runs. Words only: Stop and switching are the buttons.
const props = defineProps<{ stint: Stint }>();

const { known, timezone } = useStint();
const { discard, moveStart, setBox } = useTimerActions();
const { offered, accept } = useNotificationOffer();

const open = ref<'start' | 'box' | null>(null);
const panel = useTemplateRef<HTMLElement>('panel');

async function toggle(which: 'start' | 'box') {
    open.value = open.value === which ? null : which;
    await nextTick();
    // It opens at the end of the page, on a phone behind the Stop button.
    panel.value?.scrollIntoView({ block: 'nearest' });
}

const canFloat = ref(false);
onMounted(() => {
    // Android's Chrome has the function, and no windows to float over.
    canFloat.value =
        miniWindow.supported() && window.matchMedia('(pointer: fine)').matches;
});

const startedAt = computed(() =>
    formatTime(props.stint.started_at, timezone.value),
);

function earlier(minutes: number) {
    moveStart(toIso(Date.parse(props.stint.started_at) - minutes * 60_000));
    open.value = null;
}

const readTime = (time: string) =>
    startedAtTime(toIso(Date.now()), time, timezone.value);

const checkTime = (time: string) =>
    readTime(time) === null
        ? `It’s ${formatTime(toIso(Date.now()), timezone.value)} now. Pick a time before that.`
        : null;

function startAt(time: string) {
    const at = readTime(time);

    if (at !== null) {
        moveStart(at);
        open.value = null;
    }
}

const usual = computed(
    () => findKnown(known.value, props.stint.title)?.typical ?? null,
);
const box = computed({
    get: () => props.stint.planned_minutes,
    set: (minutes) => {
        setBox(minutes);
        open.value = null;
    },
});

const quiet =
    'min-h-11 rounded-md text-sm font-medium underline decoration-white/50 underline-offset-4 outline-offset-2 outline-white hover:decoration-white focus-visible:outline-2 aria-expanded:decoration-white aria-expanded:decoration-2';
const choice =
    'min-h-11 rounded-lg bg-black/15 px-4 text-sm font-medium transition-colors outline-offset-2 outline-white hover:bg-black/25 focus-visible:outline-2';
</script>

<template>
    <div>
        <div class="flex flex-wrap gap-x-6">
            <button
                type="button"
                :class="quiet"
                :aria-expanded="open === 'start'"
                aria-controls="running-panel"
                data-test="started-earlier"
                @click="toggle('start')"
            >
                Started earlier?
            </button>
            <button
                type="button"
                :class="quiet"
                :aria-expanded="open === 'box'"
                aria-controls="running-panel"
                data-test="time-box"
                @click="toggle('box')"
            >
                Time box
            </button>
            <button
                v-if="stint.planned_minutes && offered"
                type="button"
                :class="quiet"
                data-test="notify-me"
                @click="accept"
            >
                Notify me when time’s up
            </button>
            <button
                v-if="canFloat"
                type="button"
                :class="quiet"
                :aria-pressed="miniWindow.isOpen.value"
                data-test="mini-window"
                @click="miniWindow.toggle()"
            >
                {{
                    miniWindow.isOpen.value
                        ? 'Close mini window'
                        : 'Mini window'
                }}
            </button>
            <button
                type="button"
                :class="quiet"
                data-test="discard"
                @click="discard"
            >
                Discard
            </button>
        </div>

        <div
            id="running-panel"
            ref="panel"
            class="scroll-mb-48 text-sm sm:scroll-mb-8"
            :class="{ 'pt-2': open !== null }"
        >
            <div
                v-if="open === 'start'"
                class="flex flex-wrap items-center gap-2"
                data-test="earlier-panel"
            >
                <button
                    v-for="minutes in [5, 10, 15]"
                    :key="minutes"
                    type="button"
                    :class="choice"
                    :aria-label="`${minutes} min earlier`"
                    :data-test="`earlier-${minutes}`"
                    @click="earlier(minutes)"
                >
                    {{ minutes }} min
                </button>
                <TimeForm
                    label="or at"
                    button="Change"
                    :initial="startedAt"
                    :check="checkTime"
                    name="started-at"
                    @choose="startAt"
                />
            </div>
            <BoxChoices
                v-else-if="open === 'box'"
                v-model="box"
                :usual="usual"
                on-tone
                bare
            />
        </div>
    </div>
</template>
