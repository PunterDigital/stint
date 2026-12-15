<script setup lang="ts">
import { Form, Head, setLayoutProps } from '@inertiajs/vue3';
import { ref, watchEffect } from 'vue';
import InputError from '@/components/InputError.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    InputOTP,
    InputOTPGroup,
    InputOTPSlot,
} from '@/components/ui/input-otp';
import { Label } from '@/components/ui/label';
import { store } from '@/routes/two-factor/login';

const useRecoveryCode = ref(false);
const code = ref('');

watchEffect(() => {
    setLayoutProps({
        title: useRecoveryCode.value
            ? 'Use a recovery code'
            : 'Enter your 6-digit code',
        description: useRecoveryCode.value
            ? 'One of the codes you saved when you turned on two-step login.'
            : 'It is in your authenticator app.',
    });
});

function switchMode(clearErrors: () => void) {
    useRecoveryCode.value = !useRecoveryCode.value;
    clearErrors();
    code.value = '';
}
</script>

<template>
    <Head title="Two-step login" />

    <Form
        :key="useRecoveryCode ? 'recovery' : 'code'"
        v-bind="store.form()"
        reset-on-error
        class="grid gap-5"
        @error="code = ''"
        #default="{ errors, processing, clearErrors }"
    >
        <div v-if="useRecoveryCode" class="grid gap-2">
            <Label for="recovery_code">Recovery code</Label>
            <Input
                id="recovery_code"
                v-focus
                name="recovery_code"
                type="text"
                required
                autocomplete="one-time-code"
                class="h-11"
            />
            <InputError :message="errors.recovery_code" />
        </div>

        <div v-else class="grid gap-2">
            <input type="hidden" name="code" :value="code" />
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
                        class="size-12 text-lg"
                    />
                </InputOTPGroup>
            </InputOTP>
            <InputError :message="errors.code" />
        </div>

        <Button
            type="submit"
            class="h-12 w-full text-base"
            :disabled="processing"
        >
            Log in
        </Button>

        <Button
            type="button"
            variant="link"
            class="h-11 w-fit px-0 text-foreground"
            @click="switchMode(clearErrors)"
        >
            {{
                useRecoveryCode
                    ? 'Use a code from the app instead'
                    : 'Use a recovery code instead'
            }}
        </Button>
    </Form>
</template>
