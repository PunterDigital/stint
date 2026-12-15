<script setup lang="ts">
defineProps<{
    message?: string;
}>();
</script>

<template>
    <p
        v-show="message"
        role="alert"
        class="text-sm text-destructive-foreground"
    >
        {{ message }}
    </p>
</template>
