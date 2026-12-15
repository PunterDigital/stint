<script setup lang="ts">
import { Head, router } from '@inertiajs/vue3';
import { Mic, Square } from '@lucide/vue';
import { useNow } from '@vueuse/core';
import {
    computed,
    nextTick,
    onMounted,
    onUnmounted,
    ref,
    useTemplateRef,
    watch,
} from 'vue';
import DayLine from '@/components/stint/DayLine.vue';
import { isFree, undoKeys } from '@/components/stint/keyboard';
import MicButton from '@/components/stint/MicButton.vue';
import RunningActions from '@/components/stint/RunningActions.vue';
import RunningTask from '@/components/stint/RunningTask.vue';
import StintEditor from '@/components/stint/StintEditor.vue';
import TaskInput from '@/components/stint/TaskInput.vue';
import TaskRow from '@/components/stint/TaskRow.vue';
import ThumbDock from '@/components/stint/ThumbDock.vue';
import { useRunningWatch } from '@/components/stint/useRunningWatch';
import { useTimerActions } from '@/components/stint/useTimerActions';
import { useVoice } from '@/components/stint/useVoice';
import VoiceWords from '@/components/stint/VoiceWords.vue';
import { normalizeTitle, suggestTasks } from '@/stint/match';
import { miniWindow } from '@/stint/miniWindow';
import { useStint } from '@/stint/store';
import { formatDuration, localDay, stintSeconds, toIso } from '@/stint/time';
import type { StartInput, Stint } from '@/stint/types';

const { running, today, known, timezone } = useStint();
const { begin, stop } = useTimerActions();
const voice = useVoice();
const canTalk = voice.supported();

useRunningWatch();

const painted = computed(() => running.value !== null);

// --- Starting ---------------------------------------------------------------------------

const taskInput = useTemplateRef<InstanceType<typeof TaskInput>>('taskInput');
const switchInput =
    useTemplateRef<InstanceType<typeof TaskInput>>('switchInput');
const runningTask =
    useTemplateRef<InstanceType<typeof RunningTask>>('runningTask');

/** On a phone the keyboard would cover the page. */
const hasKeyboard = () =>
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

function focusInput() {
    if (hasKeyboard() && !running.value && !editing.value) {
        taskInput.value?.focus();
    }
}

function start(task: StartInput) {
    begin(task);
    // Not on Stop: a second Enter would end what the first one started.
    void nextTick(() => runningTask.value?.focus());
}

const recent = computed(() => suggestTasks(known.value, '', 6));

/** What you'd switch to: the last ones, without the one that runs. */
const others = computed(() => {
    const current = normalizeTitle(running.value?.title ?? '');

    return suggestTasks(known.value, '', 5)
        .filter((task) => task.key !== current)
        .slice(0, 4);
});

// --- Voice and keys ---------------------------------------------------------------------

/** The line can be hidden and still have the focus for a moment: Space twice is "done". */
function talk() {
    if (voice.state.value === 'listening') {
        voice.finish();
    } else if (canTalk && voice.state.value !== 'finishing') {
        voice.start();
    }
}

const dockState = computed(() =>
    voice.active.value ? voice.state.value : painted.value ? 'running' : 'idle',
);

function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && voice.active.value) {
        voice.cancel();

        return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
    }

    const key = event.key.toLowerCase();

    if (['listening', 'finishing'].includes(voice.state.value)) {
        const onButton =
            event.target instanceof HTMLElement &&
            event.target.closest('button, a') !== null;

        // Enter and Space on Cancel still mean Cancel.
        if (
            !event.defaultPrevented &&
            !event.repeat &&
            (key === 'v' || (!onButton && [' ', 'enter'].includes(key)))
        ) {
            event.preventDefault();
            voice.finish();
        }

        return;
    }

    if (!isFree(event)) {
        return;
    }

    if (key === 'v' && canTalk) {
        event.preventDefault();
        voice.start();
    } else if (key === '/' && !voice.active.value) {
        event.preventDefault();
        (switchInput.value ?? taskInput.value)?.focus();
    }
}

watch(voice.active, (active) => {
    if (!active) {
        // After "Type instead" or Cancel, typing is next.
        void nextTick(focusInput);
    }
});

// Stopped: the next thing can be typed straight away. After the button that had the focus
// is gone, and before the next key.
watch(
    painted,
    (is) => {
        if (!is && document.activeElement === document.body) {
            focusInput();
        }
    },
    { flush: 'post' },
);

onMounted(() => {
    window.addEventListener('keydown', onKeydown);
    focusInput();

    const url = new URL(window.location.href);

    if (url.searchParams.get('voice') === '1') {
        // Gone from the address, so a reload doesn't start listening again.
        url.searchParams.delete('voice');
        router.replace({
            url: url.pathname + url.search + url.hash,
            preserveState: true,
            preserveScroll: true,
        });
        void voice.open();
    }
});

onUnmounted(() => {
    window.removeEventListener('keydown', onKeydown);

    // The mini window can be the one that's listening.
    if (!miniWindow.isOpen.value) {
        voice.cancel();
    }
});

// --- Today ------------------------------------------------------------------------------

const now = useNow({ interval: 30_000 });
const day = computed(() =>
    localDay(toIso(now.value.getTime()), timezone.value),
);
const total = computed(() =>
    today.value.reduce(
        (sum, stint) => sum + stintSeconds(stint, now.value.getTime()),
        0,
    ),
);

const editing = ref(false);
const edited = ref<Stint | null>(null);

function edit(stint: Stint | null) {
    edited.value = stint;
    editing.value = stint !== null;
}
</script>

<template>
    <Head title="Timer" />

    <!-- Room for the buttons that float above the navigation on a phone. -->
    <div class="pb-24 sm:pb-0" data-test="timer">
        <VoiceWords v-if="voice.active.value" :on-tone="painted" />

        <div v-show="!voice.active.value">
            <RunningTask
                v-if="running"
                ref="runningTask"
                :stint="running"
                @edit="edit(running)"
                @stop="stop($event)"
            />

            <div v-else class="pt-4 sm:pt-14">
                <h1 class="sr-only">Timer</h1>
                <TaskInput
                    ref="taskInput"
                    label="What are you doing?"
                    @start="start"
                    @talk="talk"
                >
                    <template #end>
                        <div class="hidden sm:block">
                            <MicButton class="h-16 w-20 rounded-t-xl" />
                        </div>
                    </template>
                    <template #hint>
                        <p class="text-sm">
                            <span
                                v-if="canTalk"
                                class="hidden pointer-fine:inline"
                                >Press Space to talk.
                            </span>
                            Add #tag or 25m at the end if you like.
                            <template v-if="!canTalk">
                                To talk, use the microphone on your keyboard.
                            </template>
                        </p>
                    </template>
                    <template #idle>
                        <section
                            v-if="recent.length > 0"
                            class="mt-2"
                            aria-labelledby="again"
                        >
                            <h2
                                id="again"
                                class="pb-1 text-sm font-medium text-muted-foreground"
                            >
                                Start again
                            </h2>
                            <ul class="-mx-3 sm:grid sm:grid-cols-2 sm:gap-x-4">
                                <li v-for="task in recent" :key="task.key">
                                    <button
                                        type="button"
                                        class="w-full rounded-lg outline-ring transition-colors hover:bg-secondary focus-visible:outline-2"
                                        data-test="recent"
                                        @click="
                                            start({
                                                title: task.title,
                                                tags: task.tags,
                                            })
                                        "
                                    >
                                        <TaskRow :task="task" />
                                    </button>
                                </li>
                            </ul>
                        </section>
                    </template>
                </TaskInput>

                <section
                    v-if="today.length > 0"
                    class="mt-8 sm:mt-12"
                    aria-labelledby="today"
                    data-test="today"
                >
                    <div class="flex items-baseline justify-between">
                        <h2
                            id="today"
                            class="text-sm font-medium text-muted-foreground"
                        >
                            Today
                        </h2>
                        <p
                            class="font-display text-xl font-semibold tabular-nums"
                            data-test="today-total"
                        >
                            {{ formatDuration(total) }}
                        </p>
                    </div>
                    <DayLine
                        :stints="today"
                        :day="day"
                        :now="now.getTime()"
                        interactive
                        class="mt-1"
                        @select="edit"
                    />
                </section>
            </div>
        </div>

        <ThumbDock
            v-if="canTalk || painted"
            :on-tone="painted"
            :state="dockState"
            :class="{
                'sm:hidden': dockState === 'idle',
                'flex-wrap': dockState === 'invited',
            }"
        >
            <template v-if="voice.active.value">
                <button
                    type="button"
                    class="min-h-14 shrink-0 rounded-2xl px-[min(1.25rem,5vw)] text-[min(1rem,5vw)] font-medium outline-offset-3 focus-visible:outline-3"
                    :class="
                        painted
                            ? 'bg-black/15 outline-white hover:bg-black/25'
                            : 'bg-secondary outline-ring hover:bg-input'
                    "
                    data-test="voice-cancel"
                    @click="voice.cancel()"
                >
                    {{
                        voice.state.value === 'listening' ||
                        voice.state.value === 'finishing'
                            ? 'Cancel'
                            : 'Type instead'
                    }}
                </button>
                <button
                    type="button"
                    class="flex flex-1 items-center justify-center gap-3 rounded-2xl font-display text-[min(1.25rem,6vw)] font-semibold outline-offset-3 focus-visible:outline-3 sm:max-w-md"
                    :class="[
                        painted
                            ? 'bg-white text-tone outline-white'
                            : 'bg-primary text-primary-foreground outline-ring',
                        voice.state.value === 'invited'
                            ? 'order-first h-44 basis-full'
                            : 'h-[min(4.5rem,88px)]',
                    ]"
                    :disabled="voice.state.value === 'finishing'"
                    data-test="voice-main"
                    @click="
                        voice.state.value === 'listening'
                            ? voice.finish()
                            : voice.start()
                    "
                >
                    <template
                        v-if="
                            voice.state.value === 'listening' ||
                            voice.state.value === 'finishing'
                        "
                        >Done</template
                    >
                    <template v-else>
                        <Mic
                            :class="
                                voice.state.value === 'invited'
                                    ? 'size-12'
                                    : 'size-7'
                            "
                            aria-hidden="true"
                        />
                        {{
                            voice.state.value === 'invited'
                                ? 'Tap to talk'
                                : 'Try again'
                        }}
                    </template>
                </button>
            </template>

            <template v-else-if="running">
                <button
                    type="button"
                    class="flex h-[min(4.5rem,88px)] min-w-0 flex-1 items-center justify-center gap-3 rounded-2xl bg-white font-display text-xl font-semibold text-tone outline-offset-3 outline-white focus-visible:outline-3 sm:max-w-md"
                    data-test="stop"
                    @click="stop()"
                >
                    <Square class="size-5 fill-current" aria-hidden="true" />
                    Stop
                </button>
                <MicButton
                    on-tone
                    class="size-[min(4.5rem,88px)] rounded-2xl"
                />
            </template>

            <MicButton
                v-else
                class="h-[min(4.5rem,88px)] w-full rounded-2xl text-[min(1.125rem,5.5vw)]"
            >
                <span>Say what you’re doing</span>
            </MicButton>
        </ThumbDock>

        <div v-if="running" v-show="!voice.active.value" class="mt-5 sm:mt-6">
            <TaskInput
                ref="switchInput"
                label="Switch to something else"
                on-tone
                @start="start"
                @talk="talk"
            >
                <template #keys>
                    <p
                        class="hidden text-sm sm:pointer-fine:block"
                        data-test="keys"
                    >
                        Keys: / to type,
                        <template v-if="canTalk">V to talk, </template>
                        {{ undoKeys() }} to undo
                    </p>
                </template>
                <template #idle>
                    <ul
                        v-if="others.length > 0"
                        class="-mx-3 sm:grid sm:grid-cols-2 sm:gap-x-4"
                        aria-label="Switch to a recent task"
                    >
                        <li
                            v-for="(task, index) in others"
                            :key="task.key"
                            :class="{ 'max-sm:hidden': index > 2 }"
                        >
                            <button
                                type="button"
                                class="w-full rounded-lg outline-white transition-colors hover:bg-black/15 focus-visible:outline-2"
                                data-test="switch-to"
                                @click="
                                    start({
                                        title: task.title,
                                        tags: task.tags,
                                    })
                                "
                            >
                                <TaskRow :task="task" on-tone />
                            </button>
                        </li>
                    </ul>
                </template>
            </TaskInput>
            <RunningActions :key="running.id" :stint="running" class="mt-2" />
        </div>
    </div>

    <StintEditor v-model:open="editing" :stint="edited" />
</template>
