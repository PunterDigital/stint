<script setup lang="ts">
import { Check, Copy } from '@lucide/vue';
import { useClipboard } from '@vueuse/core';
import { useId } from 'vue';

const { value, label } = defineProps<{
    label: string;
    value: string;
}>();

const id = useId();
const { copy, copied } = useClipboard({ legacy: true });
</script>

<template>
    <div class="grid gap-1.5">
        <label :for="id" class="text-sm font-medium">{{ label }}</label>
        <div
            class="flex h-11 items-stretch overflow-hidden rounded-md border border-input bg-card focus-within:ring-[3px] focus-within:ring-ring/50"
        >
            <input
                :id="id"
                readonly
                :value="value"
                class="min-w-0 flex-1 bg-transparent px-3 font-mono text-sm outline-none"
                @focus="($event.target as HTMLInputElement).select()"
            />
            <button
                type="button"
                class="flex shrink-0 items-center gap-1.5 border-l border-input px-3 text-sm font-medium transition-colors outline-none hover:bg-secondary focus-visible:bg-secondary"
                :aria-label="`Copy ${label.toLowerCase()}`"
                @click="copy(value)"
            >
                <Check v-if="copied" class="size-4" aria-hidden="true" />
                <Copy v-else class="size-4" aria-hidden="true" />
                <span aria-live="polite">{{ copied ? 'Copied' : 'Copy' }}</span>
            </button>
        </div>
    </div>
</template>
