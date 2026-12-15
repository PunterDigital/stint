<script setup lang="ts">
import CopyField from '@/components/settings/CopyField.vue';

defineProps<{
    apiUrl: string;
    newToken: string | null;
}>();
</script>

<template>
    <ol class="divide-y divide-border border-y border-border text-sm">
        <li class="grid gap-1 py-4">
            <p class="font-semibold">Dictate Text</p>
            <p class="text-muted-foreground">Nothing to set.</p>
        </li>
        <li class="grid gap-3 py-4">
            <p class="font-semibold">Get Contents of URL</p>
            <CopyField label="URL" :value="`${apiUrl}/start`" />
            <p>Open the action's options (the arrow next to it), then set:</p>
            <dl class="grid gap-3">
                <div>
                    <dt class="font-medium">Method</dt>
                    <dd>POST</dd>
                </div>
                <div class="grid gap-2">
                    <dt class="font-medium">Headers: add one</dt>
                    <dd class="grid gap-3">
                        <CopyField label="Key" value="Authorization" />
                        <CopyField
                            v-if="newToken"
                            label="Value"
                            :value="`Bearer ${newToken}`"
                        />
                        <p v-else>
                            Value:
                            <code class="rounded bg-muted px-1.5 py-0.5"
                                >Bearer</code
                            >, a space, then your token from step 1
                        </p>
                    </dd>
                </div>
                <div>
                    <dt class="font-medium">Request Body: JSON, add one</dt>
                    <dd>
                        A Text field with the key
                        <code class="rounded bg-muted px-1.5 py-0.5">text</code>
                        and the variable
                        <span class="font-medium">Dictated Text</span> as its
                        value
                    </dd>
                </div>
            </dl>
        </li>
        <li class="grid gap-1 py-4">
            <p class="font-semibold">Get Dictionary Value</p>
            <p>
                Get the value for the key
                <code class="rounded bg-muted px-1.5 py-0.5">message</code> in
                <span class="font-medium">Contents of URL</span>
            </p>
        </li>
        <li class="grid gap-1 py-4">
            <p class="font-semibold">Show Notification</p>
            <p>
                Replace its text with the variable
                <span class="font-medium">Dictionary Value</span>
            </p>
        </li>
    </ol>
</template>
