<script setup lang="ts">
import { Form, Head } from '@inertiajs/vue3';
import SecurityController from '@/actions/App/Http/Controllers/Settings/SecurityController';
import Heading from '@/components/Heading.vue';
import InputError from '@/components/InputError.vue';
import type { Props as ManagePasskeysProps } from '@/components/ManagePasskeys.vue';
import ManagePasskeys from '@/components/ManagePasskeys.vue';
import type { Props as ManageTwoFactorProps } from '@/components/ManageTwoFactor.vue';
import ManageTwoFactor from '@/components/ManageTwoFactor.vue';
import PasswordInput from '@/components/PasswordInput.vue';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

// oxfmt-ignore
type Props = {
    passwordRules: string;
} & ManagePasskeysProps &
    ManageTwoFactorProps;

defineProps<Props>();
</script>

<template>
    <Head title="Security" />

    <section class="space-y-5">
        <Heading
            title="Password"
            description="Changing it logs out your other devices and removes your widget tokens."
        />

        <Form
            v-bind="SecurityController.update.form()"
            :options="{ preserveScroll: true }"
            reset-on-success
            :reset-on-error="[
                'password',
                'password_confirmation',
                'current_password',
            ]"
            class="grid gap-5"
            v-slot="{ errors, processing }"
        >
            <div class="grid gap-2">
                <Label for="current_password">Current password</Label>
                <PasswordInput
                    id="current_password"
                    name="current_password"
                    class="h-11"
                    autocomplete="current-password"
                    :aria-invalid="errors.current_password ? true : undefined"
                />
                <InputError :message="errors.current_password" />
            </div>

            <div class="grid gap-2">
                <Label for="password">New password</Label>
                <PasswordInput
                    id="password"
                    name="password"
                    class="h-11"
                    autocomplete="new-password"
                    :passwordrules="passwordRules"
                    :aria-invalid="errors.password ? true : undefined"
                />
                <InputError :message="errors.password" />
            </div>

            <div class="grid gap-2">
                <Label for="password_confirmation">New password again</Label>
                <PasswordInput
                    id="password_confirmation"
                    name="password_confirmation"
                    class="h-11"
                    autocomplete="new-password"
                    :passwordrules="passwordRules"
                    :aria-invalid="
                        errors.password_confirmation ? true : undefined
                    "
                />
                <InputError :message="errors.password_confirmation" />
            </div>

            <Button
                class="h-11 w-fit px-6"
                :disabled="processing"
                data-test="update-password-button"
            >
                Change password
            </Button>
        </Form>
    </section>

    <ManagePasskeys
        :can-manage-passkeys="canManagePasskeys"
        :passkeys="passkeys"
    />

    <ManageTwoFactor
        :can-manage-two-factor="canManageTwoFactor"
        :requires-confirmation="requiresConfirmation"
        :two-factor-enabled="twoFactorEnabled"
    />
</template>
