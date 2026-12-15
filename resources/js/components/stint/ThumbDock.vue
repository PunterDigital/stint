<script setup lang="ts">
import { watch } from 'vue';

// The big buttons. On a phone they stay above the navigation, under the thumb. On a wider
// screen they sit in the page, or at the bottom edge when the window is too low for them.
// One element for every state, so its background changes together with the page's.
const props = defineProps<{
    onTone?: boolean;
    /** What the buttons are for right now. */
    state: string;
}>();

const SETTLE_MS = 400;
let changedAt = -Infinity;

watch(
    () => props.state,
    () => (changedAt = performance.now()),
    { flush: 'sync' },
);

/**
 * The buttons change under the finger: the second tap of a double tap on Stop would land on
 * the microphone. A mouse says itself that it's a second click, so only that one is left out.
 * Keys (detail 0) always count.
 */
function onClick(event: MouseEvent) {
    const mouse = (event as PointerEvent).pointerType === 'mouse';
    const again = event.detail > (mouse ? 1 : 0);

    if (again && performance.now() - changedAt < SETTLE_MS) {
        event.preventDefault();
        event.stopPropagation();
    }
}
</script>

<template>
    <div
        class="fixed inset-x-0 bottom-[calc(var(--nav)+env(safe-area-inset-bottom))] z-30 flex gap-3 px-(--gutter) py-3 transition-colors duration-500 sm:sticky sm:bottom-0 sm:z-10 sm:mt-4 sm:px-0"
        :class="onTone ? 'bg-tone' : 'bg-background'"
        data-test="dock"
        @click.capture="onClick"
    >
        <slot />
    </div>
</template>
