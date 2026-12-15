<script setup lang="ts">
import { Pencil } from '@lucide/vue';
import { computed, useTemplateRef } from 'vue';
import ClockDigits from '@/components/stint/ClockDigits.vue';
import ProgressLine from '@/components/stint/ProgressLine.vue';
import StillGoing from '@/components/stint/StillGoing.vue';
import TagChip from '@/components/stint/TagChip.vue';
import { findKnown, normalizeTitle } from '@/stint/match';
import { useStint } from '@/stint/store';
import { formatClock } from '@/stint/time';
import type { Stint } from '@/stint/types';

// What runs, readable from across the room. Lives on the painted page: white on colour.
const props = defineProps<{ stint: Stint }>();
const emit = defineEmits<{ edit: []; stop: [endedAt: string] }>();

const { known, elapsed, colorOf } = useStint();

const like = computed(() => findKnown(known.value, props.stint.title));
const usual = computed(() => like.value?.typical ?? null);
const usualOf = computed(() =>
    like.value && like.value.key !== normalizeTitle(props.stint.title)
        ? like.value.title
        : null,
);

// As wide as the page: the more digits, the smaller. The height matters on a phone on its side.
const clockSize = computed(() => {
    const { length } = formatClock(elapsed.value);

    if (length <= 5) {
        return 'text-[min(31vw,20svh,208px)]';
    }

    return length === 7
        ? 'text-[min(23.5vw,20svh,192px)]'
        : 'text-[min(20vw,20svh,160px)]';
});

const heading = useTemplateRef<HTMLElement>('heading');
defineExpose({ focus: () => heading.value?.focus() });
</script>

<template>
    <section
        class="pt-5 [@media(max-height:30rem)]:pt-1"
        aria-label="Running now"
    >
        <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
            <h1
                ref="heading"
                tabindex="-1"
                class="max-w-full font-display text-[min(max(1.5rem,6.6vw),10vw,2.5rem)] leading-tight font-semibold tracking-tight outline-none"
            >
                <button
                    type="button"
                    class="group block max-w-full rounded-md text-left outline-offset-4 outline-white focus-visible:outline-2"
                    data-test="running-title"
                    @click="emit('edit')"
                >
                    <span class="line-clamp-3 wrap-anywhere"
                        >{{ stint.title
                        }}<Pencil
                            class="ml-3 inline size-5 align-baseline opacity-80 group-hover:opacity-100"
                            aria-hidden="true"
                    /></span>
                    <span class="sr-only">, change it</span>
                </button>
            </h1>

            <div v-if="stint.tags.length" class="flex flex-wrap gap-2">
                <TagChip
                    v-for="name in stint.tags"
                    :key="name"
                    :name="name"
                    :color="colorOf([name])"
                    on-tone
                />
            </div>
        </div>

        <ClockDigits
            :seconds="elapsed"
            class="mt-5 -ml-[0.03em] sm:mt-4 [@media(max-height:30rem)]:mt-2"
            :class="clockSize"
        />

        <ProgressLine
            class="mt-5"
            :elapsed="elapsed"
            :box="stint.planned_minutes"
            :usual="usual"
            :usual-of="usualOf"
        />

        <StillGoing
            :key="stint.id"
            :stint="stint"
            :elapsed="elapsed"
            :usual="usual"
            @stop="emit('stop', $event)"
        />
    </section>
</template>
