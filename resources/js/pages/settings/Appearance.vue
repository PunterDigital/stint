<script setup lang="ts">
import { Head } from '@inertiajs/vue3';
import AppearanceTabs from '@/components/AppearanceTabs.vue';
import Heading from '@/components/Heading.vue';
</script>

<template>
    <Head title="Appearance" />

    <section class="space-y-5">
        <Heading title="Theme" description="Saved on this device." />
        <AppearanceTabs />
    </section>
</template>
