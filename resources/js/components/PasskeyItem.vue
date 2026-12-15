<script setup lang="ts">
import { ref } from 'vue';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import type { Passkey } from '@/types/auth';

const props = defineProps<{
    passkey: Passkey;
}>();

const emit = defineEmits<{
    remove: [id: number, onError: () => void];
}>();

const isDeleting = ref(false);

const handleDelete = () => {
    isDeleting.value = true;
    emit('remove', props.passkey.id, () => {
        isDeleting.value = false;
    });
};
</script>

<template>
    <li class="flex items-center justify-between gap-4 py-3">
        <div class="min-w-0">
            <p class="truncate font-medium">{{ passkey.name }}</p>
            <p class="text-sm text-muted-foreground">
                <template v-if="passkey.last_used_at_diff">
                    Last used {{ passkey.last_used_at_diff }}
                </template>
                <template v-else>
                    Added {{ passkey.created_at_diff }}, not used yet
                </template>
            </p>
        </div>

        <Dialog>
            <DialogTrigger as-child>
                <Button
                    variant="ghost"
                    class="-mr-3 h-11 text-destructive-foreground hover:text-destructive-foreground"
                    :aria-label="`Remove ${passkey.name}`"
                >
                    Remove
                </Button>
            </DialogTrigger>

            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Remove this passkey?</DialogTitle>
                    <DialogDescription>
                        You can no longer log in with "{{ passkey.name }}".
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter class="gap-2">
                    <DialogClose as-child>
                        <Button variant="secondary" class="h-11">Cancel</Button>
                    </DialogClose>
                    <Button
                        variant="destructive"
                        class="h-11 dark:bg-destructive"
                        :disabled="isDeleting"
                        @click="handleDelete"
                    >
                        Remove passkey
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    </li>
</template>
