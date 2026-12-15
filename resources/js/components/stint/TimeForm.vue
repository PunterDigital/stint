<script setup lang="ts">
import { ref, useId } from 'vue';

// A clock time and a button, on a painted page.
const props = defineProps<{
    label: string;
    button: string;
    initial: string;
    /** What's wrong with this time, or null. */
    check: (time: string) => string | null;
    name: string;
}>();
const emit = defineEmits<{ choose: [time: string] }>();

const id = useId();
const time = ref(props.initial);
const problem = ref<string | null>(null);

function submit() {
    problem.value =
        time.value === '' ? 'Pick a time first.' : props.check(time.value);

    if (problem.value === null) {
        emit('choose', time.value);
    }
}
</script>

<template>
    <form
        class="flex flex-wrap items-center gap-2"
        novalidate
        @submit.prevent="submit"
    >
        <label :for="id">{{ label }}</label>
        <input
            :id="id"
            v-model="time"
            type="time"
            class="h-11 rounded-lg bg-white px-3 text-base font-medium text-tone tabular-nums scheme-light outline-offset-2 outline-white focus-visible:outline-2"
            :aria-invalid="problem !== null"
            :aria-describedby="problem ? `${id}-problem` : undefined"
            :data-test="`${name}-time`"
            @input="problem = null"
        />
        <button
            type="submit"
            class="h-11 rounded-lg bg-black/15 px-4 font-medium outline-offset-2 outline-white hover:bg-black/25 focus-visible:outline-2"
            :data-test="`${name}-submit`"
        >
            {{ button }}
        </button>
        <p
            v-if="problem"
            :id="`${id}-problem`"
            role="alert"
            class="w-full font-medium"
        >
            {{ problem }}
        </p>
    </form>
</template>
