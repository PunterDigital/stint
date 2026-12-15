<script setup lang="ts">
import { usePasskeyRegister } from '@laravel/passkeys/vue';
import { ref } from 'vue';
import InputError from '@/components/InputError.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const emit = defineEmits<{
    success: [];
}>();

const getDefaultPasskeyName = () => {
    const ua = navigator.userAgent;

    const browser = [
        { pattern: /Edg|Edge/, name: 'Edge' },
        { pattern: /OPR|Opera|OPiOS/, name: 'Opera' },
        { pattern: /Firefox|FxiOS/, name: 'Firefox' },
        { pattern: /Chrome|CriOS/, name: 'Chrome' },
        { pattern: /Safari/, name: 'Safari' },
    ].find(({ pattern }) => pattern.test(ua))?.name;

    const os = [
        { pattern: /iPhone/, name: 'iPhone' },
        { pattern: /iPad|Macintosh(?=.*Mobile)/, name: 'iPad' },
        { pattern: /Android/, name: 'Android' },
        { pattern: /Mac/, name: 'Mac' },
        { pattern: /Windows/, name: 'Windows' },
    ].find(({ pattern }) => pattern.test(ua))?.name;

    return [browser, os].filter(Boolean).join(' on ') || '';
};

const name = ref(getDefaultPasskeyName());
const showForm = ref(false);

const { register, isLoading, error, isSupported } = usePasskeyRegister({
    onSuccess: () => {
        name.value = getDefaultPasskeyName();
        showForm.value = false;
        emit('success');
    },
});

const handleSubmit = async (event: Event) => {
    event.preventDefault();

    if (!name.value.trim()) {
        return;
    }

    await register(name.value);
};

const handleCancel = () => {
    showForm.value = false;
    name.value = getDefaultPasskeyName();
};
</script>

<template>
    <p v-if="!isSupported" class="text-sm text-muted-foreground">
        This browser can't make passkeys.
    </p>

    <Button
        v-else-if="!showForm"
        variant="outline"
        class="h-11"
        @click="showForm = true"
    >
        Add a passkey
    </Button>

    <form v-else class="grid gap-4" @submit="handleSubmit">
        <div class="grid gap-2">
            <Label for="passkey-name">Name of this device</Label>
            <Input
                id="passkey-name"
                v-model="name"
                v-focus
                type="text"
                required
                class="h-11"
            />
        </div>

        <InputError v-if="error" :message="error" />

        <div class="flex gap-2">
            <Button
                type="submit"
                class="h-11"
                :disabled="isLoading || !name.trim()"
            >
                Save passkey
            </Button>
            <Button
                type="button"
                variant="ghost"
                class="h-11"
                @click="handleCancel"
            >
                Cancel
            </Button>
        </div>
    </form>
</template>
