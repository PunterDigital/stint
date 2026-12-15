<script setup lang="ts">
import { Form } from '@inertiajs/vue3';
import { onUnmounted, ref } from 'vue';
import Heading from '@/components/Heading.vue';
import TwoFactorRecoveryCodes from '@/components/TwoFactorRecoveryCodes.vue';
import TwoFactorSetupModal from '@/components/TwoFactorSetupModal.vue';
import { Button } from '@/components/ui/button';
import { useTwoFactorAuth } from '@/composables/useTwoFactorAuth';
import { disable, enable } from '@/routes/two-factor';

export type Props = {
    canManageTwoFactor?: boolean;
    requiresConfirmation?: boolean;
    twoFactorEnabled?: boolean;
};

const {
    canManageTwoFactor = false,
    requiresConfirmation = false,
    twoFactorEnabled = false,
} = defineProps<Props>();

const { hasSetupData, clearTwoFactorAuthData } = useTwoFactorAuth();
const showSetupModal = ref<boolean>(false);

onUnmounted(() => clearTwoFactorAuthData());
</script>

<template>
    <section v-if="canManageTwoFactor" class="space-y-5">
        <Heading
            title="Two-step login"
            :description="
                twoFactorEnabled
                    ? 'On. After your password you enter a 6-digit code from your authenticator app.'
                    : 'After your password you also enter a 6-digit code from an authenticator app on your phone.'
            "
        />

        <template v-if="!twoFactorEnabled">
            <Button
                v-if="hasSetupData"
                variant="outline"
                class="h-11"
                @click="showSetupModal = true"
            >
                Finish setting up
            </Button>
            <Form
                v-else
                v-bind="enable.form()"
                #default="{ processing }"
                @success="showSetupModal = true"
            >
                <Button
                    type="submit"
                    variant="outline"
                    class="h-11"
                    :disabled="processing"
                >
                    Turn on
                </Button>
            </Form>
        </template>

        <template v-else>
            <TwoFactorRecoveryCodes />

            <Form v-bind="disable.form()" #default="{ processing }">
                <Button
                    type="submit"
                    variant="outline"
                    class="h-11 text-destructive-foreground hover:text-destructive-foreground"
                    :disabled="processing"
                >
                    Turn off two-step login
                </Button>
            </Form>
        </template>

        <TwoFactorSetupModal
            v-model:isOpen="showSetupModal"
            :requires-confirmation="requiresConfirmation"
            :two-factor-enabled="twoFactorEnabled"
        />
    </section>
</template>
