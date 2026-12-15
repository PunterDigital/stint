<script setup lang="ts">
defineProps<{
    number: number;
    title: string;
}>();
</script>

<template>
    <li class="relative grid gap-3 pl-11">
        <span
            class="absolute top-0 left-0 grid size-7 place-items-center rounded-lg bg-foreground text-sm font-semibold text-background"
            aria-hidden="true"
        >
            {{ number }}
        </span>
        <h4 class="pt-0.5 font-medium">{{ title }}</h4>
        <slot />
    </li>
</template>
