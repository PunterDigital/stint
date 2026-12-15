<script setup lang="ts">
import { Form, Head } from '@inertiajs/vue3';
import InputError from '@/components/InputError.vue';
import StatusMessage from '@/components/StatusMessage.vue';
import TextLink from '@/components/TextLink.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { login } from '@/routes';
import { email } from '@/routes/password';

defineOptions({
    layout: {
        title: 'Forgot your password?',
        description: 'You get an email with a link to choose a new one.',
    },
});

defineProps<{
    status?: string;
}>();
</script>

<template>
    <Head title="Forgot your password?" />

    <StatusMessage v-if="status" class="mb-6">{{ status }}</StatusMessage>

    <Form
        v-bind="email.form()"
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

        <Button
            class="h-12 w-full text-base"
            :disabled="processing"
            data-test="email-password-reset-link-button"
        >
            <Spinner v-if="processing" />
            Send the link
        </Button>

        <p class="text-sm">
            <TextLink :href="login()">Back to log in</TextLink>
        </p>
    </Form>
</template>
