<script setup lang="ts">
import { Head } from '@inertiajs/vue3';
import Heading from '@/components/Heading.vue';
import TagManager from '@/components/stint/TagManager.vue';
</script>

<template>
    <Head title="Tags" />

    <h1 class="sr-only">Tags</h1>

    <div class="space-y-6">
        <Heading
            variant="small"
            title="Tags"
            description="A new tag is made the first time you use it. Here you can rename, recolour or delete them."
        />
        <TagManager />
    </div>
</template>
