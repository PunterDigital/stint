<script setup lang="ts">
import { Form, Head, usePage } from '@inertiajs/vue3';
import { computed, ref } from 'vue';
import ProfileController from '@/actions/App/Http/Controllers/Settings/ProfileController';
import DeleteUser from '@/components/DeleteUser.vue';
import Heading from '@/components/Heading.vue';
import InputError from '@/components/InputError.vue';
import PasswordInput from '@/components/PasswordInput.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const page = usePage();
const user = computed(() => page.props.auth.user);

const email = ref(user.value.email);
const newEmail = computed(
    () => email.value.trim().toLowerCase() !== user.value.email,
);
</script>

<template>
    <Head title="Account" />

    <section class="space-y-5">
        <Heading
            title="Account"
            description="You log in with this email address."
        />

        <Form
            v-bind="ProfileController.update.form()"
            :options="{ preserveScroll: true }"
            class="grid gap-5"
            v-slot="{ errors, processing }"
        >
            <div class="grid gap-2">
                <Label for="name">Name</Label>
                <Input
                    id="name"
                    name="name"
                    class="h-11"
                    :default-value="user.name"
                    required
                    autocomplete="name"
                    :aria-invalid="errors.name ? true : undefined"
                />
                <InputError :message="errors.name" />
            </div>

            <div class="grid gap-2">
                <Label for="email">Email address</Label>
                <Input
                    id="email"
                    type="email"
                    name="email"
                    class="h-11"
                    v-model="email"
                    required
                    autocomplete="username"
                    :aria-invalid="errors.email ? true : undefined"
                />
                <InputError :message="errors.email" />
            </div>

            <div v-if="newEmail" class="grid gap-2">
                <Label for="current_password">Current password</Label>
                <PasswordInput
                    id="current_password"
                    name="current_password"
                    class="h-11"
                    required
                    autocomplete="current-password"
                    :aria-invalid="errors.current_password ? true : undefined"
                />
                <InputError :message="errors.current_password" />
            </div>

            <Button
                class="h-11 w-fit px-6"
                :disabled="processing"
                data-test="update-profile-button"
            >
                Save
            </Button>
        </Form>
    </section>

    <DeleteUser />
</template>
