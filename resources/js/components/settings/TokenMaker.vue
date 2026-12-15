<script setup lang="ts">
import { Form } from '@inertiajs/vue3';
import CopyField from '@/components/settings/CopyField.vue';
import InputError from '@/components/InputError.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { store } from '@/routes/widgets';

defineProps<{
    newToken: string | null;
    /** Suggested name, so one tap is enough. */
    device: string;
}>();
</script>

<template>
    <div
        v-if="newToken"
        class="grid gap-4 rounded-xl border-2 border-primary bg-card p-4 dark:border-ring"
        data-test="new-token"
    >
        <p class="font-medium">Copy it now. It is not shown again.</p>
        <CopyField label="Header value" :value="`Bearer ${newToken}`" />
        <CopyField label="Token only" :value="newToken" />
    </div>

    <Form
        v-else
        v-bind="store.form()"
        :options="{ preserveScroll: true }"
        v-slot="{ errors, processing }"
        class="grid gap-2"
    >
        <Label for="token-name">Name</Label>
        <div class="flex gap-2">
            <Input
                id="token-name"
                :key="device"
                name="name"
                :default-value="device"
                required
                maxlength="40"
                class="h-11 bg-card"
                :aria-invalid="errors.name ? true : undefined"
            />
            <Button
                type="submit"
                class="h-11"
                :disabled="processing"
                data-test="make-token"
            >
                Make token
            </Button>
        </div>
        <InputError :message="errors.name" />
    </Form>
</template>
