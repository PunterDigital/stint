<script setup lang="ts">
import { Form } from '@inertiajs/vue3';
import { ref } from 'vue';
import AlertError from '@/components/AlertError.vue';
import { Button } from '@/components/ui/button';
import { useTwoFactorAuth } from '@/composables/useTwoFactorAuth';
import { regenerateRecoveryCodes } from '@/routes/two-factor';

const { recoveryCodesList, fetchRecoveryCodes, errors } = useTwoFactorAuth();
const shown = ref(false);

async function toggle() {
    if (!shown.value && !recoveryCodesList.value.length) {
        await fetchRecoveryCodes();
    }

    shown.value = !shown.value;
}
</script>

<template>
    <div class="space-y-4">
        <p class="text-sm">
            If you lose your phone, a recovery code lets you in. Each one works
            once. Keep them in your password manager.
        </p>

        <div v-if="shown" class="space-y-4">
            <AlertError v-if="errors.length" :errors="errors" />
            <ul
                v-else
                class="grid gap-1 rounded-lg bg-muted p-4 font-mono text-sm sm:grid-cols-2"
            >
                <li v-for="code in recoveryCodesList" :key="code">
                    {{ code }}
                </li>
            </ul>
        </div>

        <div class="flex flex-wrap gap-2">
            <Button
                variant="outline"
                class="h-11"
                :aria-expanded="shown"
                @click="toggle"
            >
                {{ shown ? 'Hide recovery codes' : 'Show recovery codes' }}
            </Button>
            <Form
                v-if="shown && recoveryCodesList.length"
                v-bind="regenerateRecoveryCodes.form()"
                :options="{ preserveScroll: true }"
                #default="{ processing }"
                @success="fetchRecoveryCodes"
            >
                <Button
                    type="submit"
                    variant="ghost"
                    class="h-11"
                    :disabled="processing"
                >
                    Make new codes
                </Button>
            </Form>
        </div>
    </div>
</template>
