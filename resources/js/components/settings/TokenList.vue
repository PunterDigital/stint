<script setup lang="ts">
import { router } from '@inertiajs/vue3';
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
} from '@/components/ui/dialog';
import { destroy } from '@/routes/widgets';

export type WidgetToken = {
    id: number;
    name: string;
    last_used_at: string | null;
    created_at: string;
};

defineProps<{ tokens: WidgetToken[] }>();

const removing = ref<WidgetToken | null>(null);
const busy = ref(false);

function remove() {
    if (!removing.value) {
        return;
    }

    router.delete(destroy.url(removing.value.id), {
        preserveScroll: true,
        onStart: () => (busy.value = true),
        onFinish: () => {
            busy.value = false;
            removing.value = null;
        },
    });
}

const formatter = new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
});
const when = (date: string) => formatter.format(new Date(date));
</script>

<template>
    <ul class="divide-y divide-border border-y border-border">
        <li
            v-for="token in tokens"
            :key="token.id"
            class="flex items-center justify-between gap-4 py-3"
            data-test="token"
        >
            <div class="min-w-0">
                <p class="truncate font-medium">{{ token.name }}</p>
                <p class="text-sm text-muted-foreground">
                    {{
                        token.last_used_at
                            ? `Last used ${when(token.last_used_at)}`
                            : `Made ${when(token.created_at)}, not used yet`
                    }}
                </p>
            </div>
            <Button
                variant="ghost"
                class="-mr-3 h-11 text-destructive-foreground hover:text-destructive-foreground"
                :aria-label="`Remove ${token.name}`"
                @click="removing = token"
            >
                Remove
            </Button>
        </li>
    </ul>

    <Dialog
        :open="removing !== null"
        @update:open="(open) => !open && (removing = null)"
    >
        <DialogContent>
            <DialogHeader>
                <DialogTitle>Remove "{{ removing?.name }}"?</DialogTitle>
                <DialogDescription>
                    The widget that uses it stops working at once.
                </DialogDescription>
            </DialogHeader>
            <DialogFooter class="gap-2">
                <DialogClose as-child>
                    <Button variant="secondary" class="h-11">Cancel</Button>
                </DialogClose>
                <Button
                    variant="destructive"
                    class="h-11 dark:bg-destructive"
                    :disabled="busy"
                    data-test="confirm-remove-token"
                    @click="remove"
                >
                    Remove token
                </Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
</template>
