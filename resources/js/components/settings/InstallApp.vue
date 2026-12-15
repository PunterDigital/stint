<script setup lang="ts">
import { Button } from '@/components/ui/button';
import { canInstall, install, isInstalled } from '@/stint/pwa';

/** The instructions are for the device being used, not for another one. */
defineProps<{ onThisDevice: boolean }>();
</script>

<template>
    <p v-if="onThisDevice && isInstalled" class="text-sm text-muted-foreground">
        Done: you are using the installed app.
    </p>
    <Button
        v-else-if="onThisDevice && canInstall"
        class="h-11 w-fit"
        data-test="install"
        @click="install"
    >
        Install Stint
    </Button>
    <!-- How to do it by hand, where the browser gives us no button. -->
    <p v-else class="text-sm"><slot /></p>
</template>
