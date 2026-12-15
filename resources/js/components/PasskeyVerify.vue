<script setup lang="ts">
import type { UrlMethodPair } from '@inertiajs/core';
import { router } from '@inertiajs/vue3';
import { usePasskeyVerify } from '@laravel/passkeys/vue';
import { KeyRound } from '@lucide/vue';
import InputError from '@/components/InputError.vue';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

type Props = {
    routes?: {
        options: UrlMethodPair;
        submit: UrlMethodPair;
    };
    label?: string;
    separator?: string;
};

const {
    routes,
    label = 'Log in with a passkey',
    separator = 'or your email address',
} = defineProps<Props>();

const { verify, isLoading, error, isSupported } = usePasskeyVerify({
    ...(routes
        ? {
              routes: {
                  options: routes.options.url,
                  submit: routes.submit.url,
              },
          }
        : {}),
    onSuccess: (response) => {
        router.visit(response.redirect ?? '/');
    },
});
</script>

<template>
    <div v-if="isSupported">
        <Button
            type="button"
            variant="outline"
            class="h-12 w-full bg-card text-base"
            :disabled="isLoading"
            @click="verify"
        >
            <Spinner v-if="isLoading" />
            <KeyRound v-else class="size-4" aria-hidden="true" />
            {{ label }}
        </Button>
        <InputError v-if="error" :message="error" class="mt-2" />

        <p
            class="my-6 flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"
        >
            {{ separator }}
        </p>
    </div>
</template>
