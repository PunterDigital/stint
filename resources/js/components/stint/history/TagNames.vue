<script setup lang="ts">
import { toneStyle } from '@/stint/colors';
import { useStint } from '@/stint/store';

// Tags as plain text with their mark: in a long list, chips would be louder than the times.
defineProps<{ tags: string[] }>();

const store = useStint();
</script>

<template>
    <span
        v-for="name in tags"
        :key="name"
        :style="toneStyle(store.colorOf([name]))"
        class="inline-flex max-w-full items-center gap-1.5 text-sm text-muted-foreground"
    >
        <span
            class="h-3 w-1.5 shrink-0 rounded-full bg-tone-text"
            aria-hidden="true"
        />
        <span class="truncate">{{ name }}</span>
    </span>
</template>
