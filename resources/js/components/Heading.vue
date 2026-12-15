<script setup lang="ts">
defineProps<{
    title: string;
    description?: string;
}>();
</script>

<template>
    <header class="max-w-prose">
        <h2 class="font-display text-xl font-semibold tracking-tight">
            {{ title }}
        </h2>
        <p v-if="description" class="mt-1 text-sm text-muted-foreground">
            {{ description }}
        </p>
    </header>
</template>
