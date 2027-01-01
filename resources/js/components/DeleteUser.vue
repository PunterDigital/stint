<script setup lang="ts">
import { Form } from '@inertiajs/vue3';
import { useTemplateRef } from 'vue';
import ProfileController from '@/actions/App/Http/Controllers/Settings/ProfileController';
import Heading from '@/components/Heading.vue';
import InputError from '@/components/InputError.vue';
import PasswordInput from '@/components/PasswordInput.vue';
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
import { Label } from '@/components/ui/label';
import { login } from '@/routes';
import { clearAppCaches } from '@/stint/pwa';

const passwordInput = useTemplateRef('passwordInput');

function gone() {
    clearAppCaches();
    // A full page load, so nothing of this account stays in memory.
    window.location.replace(login.url());
}
</script>

<template>
    <section class="space-y-5">
        <Heading
            title="Delete account"
            description="Your stints, tags and widget tokens are deleted with it. This can't be undone, so export your history first if you want to keep it."
        />

        <Dialog>
            <DialogTrigger as-child>
                <Button
                    variant="outline"
                    class="h-11 text-destructive-foreground hover:text-destructive-foreground"
                    data-test="delete-user-button"
                >
                    Delete account
                </Button>
            </DialogTrigger>
            <DialogContent>
                <Form
                    v-bind="ProfileController.destroy.form()"
                    reset-on-success
                    :options="{ preserveScroll: true }"
                    class="space-y-6"
                    v-slot="{ errors, processing, reset, clearErrors }"
                    @error="() => passwordInput?.focus()"
                    @success="gone"
                >
                    <DialogHeader>
                        <DialogTitle>Delete your account?</DialogTitle>
                        <DialogDescription>
                            Everything in it is deleted for good. Enter your
                            password to go ahead.
                        </DialogDescription>
                    </DialogHeader>

                    <div class="grid gap-2">
                        <Label for="delete-password">Password</Label>
                        <PasswordInput
                            id="delete-password"
                            ref="passwordInput"
                            name="password"
                            autocomplete="current-password"
                            class="h-11"
                        />
                        <InputError :message="errors.password" />
                    </div>

                    <DialogFooter class="gap-2">
                        <DialogClose as-child>
                            <Button
                                type="button"
                                variant="secondary"
                                class="h-11"
                                @click="
                                    () => {
                                        clearErrors();
                                        reset();
                                    }
                                "
                            >
                                Cancel
                            </Button>
                        </DialogClose>

                        <Button
                            type="submit"
                            variant="destructive"
                            class="h-11 dark:bg-destructive"
                            :disabled="processing"
                            data-test="confirm-delete-user-button"
                        >
                            Delete account
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    </section>
</template>
