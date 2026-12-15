<script setup lang="ts">
defineOptions({ inheritAttrs: false });
</script>

<template>
    <!-- A day as a line, and one thick stretch of it: a stint. -->
    <svg viewBox="0 0 32 32" fill="none" v-bind="$attrs" aria-hidden="true">
        <rect
            x="2"
            y="14.5"
            width="28"
            height="3"
            rx="1.5"
            fill="currentColor"
            opacity=".4"
        />
        <rect x="9" y="9" width="13" height="14" rx="4" fill="currentColor" />
    </svg>
</template>
