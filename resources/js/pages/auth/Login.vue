<script setup lang="ts">
import { Form, Head } from '@inertiajs/vue3';
import InputError from '@/components/InputError.vue';
import PasskeyVerify from '@/components/PasskeyVerify.vue';
import PasswordInput from '@/components/PasswordInput.vue';
import StatusMessage from '@/components/StatusMessage.vue';
import TextLink from '@/components/TextLink.vue';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { register } from '@/routes';
import { store } from '@/routes/login';
import { request } from '@/routes/password';

defineOptions({
    layout: {
        title: 'Say it, start it.',
        description: 'Log in to start your timer.',
    },
});

defineProps<{
    status?: string;
    canResetPassword: boolean;
    canRegister: boolean;
}>();
</script>

<template>
    <Head title="Log in" />

    <StatusMessage v-if="status" class="mb-6">{{ status }}</StatusMessage>

    <PasskeyVerify />

    <Form
        v-bind="store.form()"
        :reset-on-success="['password']"
        v-slot="{ errors, processing }"
        class="grid gap-5"
    >
        <div class="grid gap-2">
            <Label for="email">Email address</Label>
            <Input
                id="email"
                v-focus
                type="email"
                name="email"
                required
                autocomplete="username"
                class="h-11"
                :aria-invalid="errors.email ? true : undefined"
            />
            <InputError :message="errors.email" />
        </div>

        <div class="grid gap-2">
            <Label for="password">Password</Label>
            <PasswordInput
                id="password"
                name="password"
                required
                autocomplete="current-password"
                class="h-11"
                :aria-invalid="errors.password ? true : undefined"
            />
            <InputError :message="errors.password" />
        </div>

        <Label for="remember" class="min-h-11 w-fit gap-3">
            <Checkbox
                id="remember"
                name="remember"
                :default-value="true"
                class="size-5"
            />
            Stay logged in
        </Label>

        <Button
            type="submit"
            class="h-12 w-full text-base"
            :disabled="processing"
            data-test="login-button"
        >
            <Spinner v-if="processing" />
            Log in
        </Button>

        <p
            v-if="canResetPassword || canRegister"
            class="flex flex-wrap gap-x-6 gap-y-2 text-sm"
        >
            <TextLink v-if="canResetPassword" :href="request()">
                Forgot your password?
            </TextLink>
            <TextLink
                v-if="canRegister"
                :href="register()"
                data-test="sign-up-link"
            >
                Create an account
            </TextLink>
        </p>
    </Form>
</template>
