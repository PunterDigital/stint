<script setup lang="ts">
import AppLogoIcon from '@/components/AppLogoIcon.vue';
import { Toaster } from '@/components/ui/sonner';

const { title = '', description = '' } = defineProps<{
    title?: string;
    description?: string;
}>();
</script>

<template>
    <div
        class="flex min-h-svh flex-col bg-background px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]"
    >
        <main class="m-auto w-full max-w-sm py-8">
            <p
                class="flex items-center gap-2 font-display text-lg font-semibold tracking-tight"
            >
                <AppLogoIcon class="size-8 text-primary dark:text-ring" />
                Stint
            </p>
            <h1
                class="mt-8 font-display text-4xl leading-[1.05] font-semibold tracking-tight text-balance"
            >
                {{ title }}
            </h1>
            <p v-if="description" class="mt-3 text-muted-foreground">
                {{ description }}
            </p>
            <div class="mt-8">
                <slot />
            </div>
        </main>

        <Toaster />
    </div>
</template>
