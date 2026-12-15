<script setup lang="ts">
import { X } from '@lucide/vue';
import { computed } from 'vue';
import { toneStyle } from '@/stint/colors';
import type { TagColor } from '@/stint/types';

const props = withDefaults(
    defineProps<{
        name: string;
        color: TagColor;
        removable?: boolean;
        as?: 'span' | 'button';
        /** On a page painted in the stint's colour: an outline, with no colour of its own. */
        onTone?: boolean;
    }>(),
    { as: 'span' },
);

const emit = defineEmits<{ remove: []; click: [event: MouseEvent] }>();

// Not set on a painted page, where it would recolour everything inside the chip.
const style = computed(() =>
    props.onTone ? undefined : toneStyle(props.color),
);
</script>

<template>
    <component
        :is="as"
        :type="as === 'button' ? 'button' : undefined"
        :style="style"
        class="relative inline-flex h-8 max-w-full items-center gap-2 rounded-lg px-2.5 text-sm font-medium"
        :class="[
            onTone
                ? 'border border-white/50 text-white'
                : 'bg-secondary text-secondary-foreground',
            as === 'button' &&
                'transition-shadow after:absolute after:inset-x-0 after:-inset-y-1.5 hover:ring-2 hover:ring-tone-text/40 aria-pressed:ring-2 aria-pressed:ring-tone-text',
        ]"
        data-test="tag-chip"
        @click="emit('click', $event)"
    >
        <span
            v-if="!onTone"
            class="h-3.5 w-1.5 shrink-0 rounded-full bg-tone-text"
            aria-hidden="true"
        />
        <span class="truncate">{{ name }}</span>
        <button
            v-if="removable && as === 'span'"
            type="button"
            class="relative -mr-1 grid size-5 shrink-0 place-items-center rounded-md after:absolute after:-inset-3 hover:bg-foreground/10"
            :aria-label="`Remove tag ${name}`"
            data-test="remove-tag"
            @click.stop="emit('remove')"
        >
            <X class="size-3.5" aria-hidden="true" />
        </button>
    </component>
</template>
