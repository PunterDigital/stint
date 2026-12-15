<script setup lang="ts">
import { computed, ref } from 'vue';
import { firstTimeAfter } from '@/components/stint/clockTime';
import { looksForgotten } from '@/components/stint/progress';
import { recall, remember } from '@/components/stint/remember';
import TimeForm from '@/components/stint/TimeForm.vue';
import { useStint } from '@/stint/store';
import { formatTime, toIso } from '@/stint/time';
import type { Stint } from '@/stint/types';

const props = defineProps<{
    stint: Stint;
    elapsed: number;
    usual: number | null;
}>();
const emit = defineEmits<{ stop: [endedAt: string] }>();

const { timezone } = useStint();
const choosing = ref(false);

/** "<stint id> <seconds>" of the last "Yes", kept so a reload doesn't ask again. */
const answer = ref(recall('still-going') ?? '');
const saidYesAt = computed(() => {
    const [id, seconds] = answer.value.split(' ');

    return id === props.stint.id ? Number(seconds) : null;
});

const asking = computed(() =>
    looksForgotten(props.elapsed, props.usual, saidYesAt.value),
);

function yes() {
    answer.value = `${props.stint.id} ${props.elapsed}`;
    remember('still-going', answer.value);
    choosing.value = false;
}

/** Where it would have ended if it took as long as usual: the best first guess. */
const guess = computed(() =>
    props.usual === null
        ? ''
        : formatTime(
              toIso(Date.parse(props.stint.started_at) + props.usual * 1000),
              timezone.value,
          ),
);

const endAt = (time: string) =>
    firstTimeAfter(props.stint.started_at, time, timezone.value);

const check = (time: string) =>
    Date.parse(endAt(time)) > Date.now()
        ? `It started at ${formatTime(props.stint.started_at, timezone.value)}. Pick a time between then and now.`
        : null;
</script>

<template>
    <div
        v-if="asking"
        role="region"
        aria-label="Still going?"
        class="mt-6 rounded-xl bg-black/15 p-4"
        data-test="still-going"
    >
        <p class="font-display text-xl font-semibold">Still going?</p>
        <div v-if="!choosing" class="mt-3 flex flex-wrap gap-2">
            <button
                type="button"
                class="h-11 rounded-lg bg-white px-5 font-semibold text-tone outline-offset-2 outline-white focus-visible:outline-2"
                data-test="still-going-yes"
                @click="yes"
            >
                Yes
            </button>
            <button
                type="button"
                class="h-11 rounded-lg bg-black/15 px-4 font-medium outline-offset-2 outline-white hover:bg-black/25 focus-visible:outline-2"
                data-test="still-going-no"
                @click="choosing = true"
            >
                No, I stopped at…
            </button>
        </div>
        <TimeForm
            v-else
            class="mt-3"
            label="I stopped at"
            button="Stop it there"
            :initial="guess"
            :check="check"
            name="stopped-at"
            @choose="emit('stop', endAt($event))"
        />
    </div>
</template>
