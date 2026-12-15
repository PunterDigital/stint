<script setup lang="ts">
import { Monitor, Moon, Sun } from '@lucide/vue';
import { useAppearance } from '@/composables/useAppearance';

const { appearance, updateAppearance } = useAppearance();

const choices = [
    { value: 'light', Icon: Sun, label: 'Light' },
    { value: 'dark', Icon: Moon, label: 'Dark' },
    { value: 'system', Icon: Monitor, label: 'Same as device' },
] as const;
</script>

<template>
    <div
        class="flex w-fit max-w-full flex-wrap gap-1 rounded-xl bg-secondary p-1"
        role="group"
        aria-label="Theme"
    >
        <button
            v-for="{ value, Icon, label } in choices"
            :key="value"
            type="button"
            class="flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs"
            :aria-pressed="appearance === value"
            :data-test="`theme-${value}`"
            @click="updateAppearance(value)"
        >
            <component :is="Icon" class="size-4" aria-hidden="true" />
            {{ label }}
        </button>
    </div>
</template>
