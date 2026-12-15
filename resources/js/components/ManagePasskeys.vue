<script setup lang="ts">
import { router } from '@inertiajs/vue3';
import { destroy } from '@/actions/Laravel/Passkeys/Http/Controllers/PasskeyRegistrationController';
import Heading from '@/components/Heading.vue';
import PasskeyItem from '@/components/PasskeyItem.vue';
import PasskeyRegister from '@/components/PasskeyRegister.vue';
import type { Passkey } from '@/types/auth';

export type Props = {
    canManagePasskeys?: boolean;
    passkeys?: Passkey[];
};

const { canManagePasskeys = false, passkeys = [] } = defineProps<Props>();

const handleDelete = (id: number, onError: () => void) => {
    router.delete(destroy.url(id), {
        preserveScroll: true,
        onError,
    });
};

const handleRegisterSuccess = () => {
    router.reload();
};
</script>

<template>
    <section v-if="canManagePasskeys" class="space-y-5">
        <Heading
            title="Passkeys"
            description="Log in with your fingerprint, face or screen lock instead of a password."
        />

        <ul
            v-if="passkeys.length"
            class="divide-y divide-border border-y border-border"
        >
            <PasskeyItem
                v-for="passkey in passkeys"
                :key="passkey.id"
                :passkey="passkey"
                @remove="handleDelete"
            />
        </ul>

        <PasskeyRegister @success="handleRegisterSuccess" />
    </section>
</template>
