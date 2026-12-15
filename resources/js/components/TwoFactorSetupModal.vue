<script setup lang="ts">
import { Form } from '@inertiajs/vue3';
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import AlertError from '@/components/AlertError.vue';
import CopyField from '@/components/settings/CopyField.vue';
import InputError from '@/components/InputError.vue';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    InputOTP,
    InputOTPGroup,
    InputOTPSlot,
} from '@/components/ui/input-otp';
import { Spinner } from '@/components/ui/spinner';
import { useTwoFactorAuth } from '@/composables/useTwoFactorAuth';
import { confirm } from '@/routes/two-factor';

const { requiresConfirmation, twoFactorEnabled } = defineProps<{
    requiresConfirmation: boolean;
    twoFactorEnabled: boolean;
}>();
const isOpen = defineModel<boolean>('isOpen');

const { qrCodeSvg, manualSetupKey, clearSetupData, fetchSetupData, errors } =
    useTwoFactorAuth();

const verifying = ref(false);
const code = ref('');
const pinInput = useTemplateRef('pinInput');

const text = computed(() => {
    if (verifying.value) {
        return {
            title: 'Enter the 6-digit code',
            description: 'Your authenticator app now shows one for Stint.',
        };
    }

    return {
        title: 'Scan this with your authenticator app',
        description: 'Or type the key into the app by hand.',
    };
});

async function next() {
    if (!requiresConfirmation) {
        clearSetupData();
        isOpen.value = false;

        return;
    }

    verifying.value = true;
    await nextTick();
    pinInput.value?.querySelector('input')?.focus();
}

watch(isOpen, async (open) => {
    if (!open) {
        if (twoFactorEnabled) {
            clearSetupData();
        }

        verifying.value = false;
        code.value = '';
    } else if (!qrCodeSvg.value) {
        await fetchSetupData();
    }
});
</script>

<template>
    <Dialog :open="isOpen" @update:open="isOpen = $event">
        <DialogContent class="sm:max-w-md">
            <DialogHeader>
                <DialogTitle>{{ text.title }}</DialogTitle>
                <DialogDescription>{{ text.description }}</DialogDescription>
            </DialogHeader>

            <Form
                v-if="verifying"
                v-bind="confirm.form()"
                error-bag="confirmTwoFactorAuthentication"
                reset-on-error
                v-slot="{ errors: formErrors, processing }"
                class="grid gap-5"
                @finish="code = ''"
                @success="isOpen = false"
            >
                <input type="hidden" name="code" :value="code" />
                <div ref="pinInput" class="grid gap-2">
                    <InputOTP
                        id="otp"
                        v-model="code"
                        :maxlength="6"
                        :disabled="processing"
                        aria-label="6-digit code"
                        autofocus
                    >
                        <InputOTPGroup>
                            <InputOTPSlot
                                v-for="index in 6"
                                :key="index"
                                :index="index - 1"
                                class="size-11 text-lg"
                            />
                        </InputOTPGroup>
                    </InputOTP>
                    <InputError :message="formErrors?.code" />
                </div>

                <div class="flex gap-2">
                    <Button
                        type="submit"
                        class="h-11 flex-1"
                        :disabled="processing || code.length < 6"
                    >
                        Turn on
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        class="h-11"
                        :disabled="processing"
                        @click="verifying = false"
                    >
                        Back
                    </Button>
                </div>
            </Form>

            <AlertError v-else-if="errors.length" :errors="errors" />

            <div v-else class="grid gap-5">
                <!-- Always dark on white: many apps can't read an inverted code. -->
                <div
                    class="mx-auto grid size-56 place-items-center rounded-lg bg-white p-4 text-black"
                >
                    <Spinner v-if="!qrCodeSvg" class="size-6" />
                    <div
                        v-else
                        class="size-full [&>svg]:size-full"
                        v-html="qrCodeSvg"
                    />
                </div>

                <CopyField
                    v-if="manualSetupKey"
                    label="Setup key"
                    :value="manualSetupKey"
                />

                <Button class="h-11 w-full" @click="next">Next</Button>
            </div>
        </DialogContent>
    </Dialog>
</template>
