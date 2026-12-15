<script setup lang="ts">
import { Link, router } from '@inertiajs/vue3';
import { nextTick, onMounted, ref, useTemplateRef, watch } from 'vue';
import { toast } from 'vue-sonner';
import { Button } from '@/components/ui/button';
import { useCurrentUrl } from '@/composables/useCurrentUrl';
import { login, logout } from '@/routes';
import { edit as appearance } from '@/routes/appearance';
import { edit as account } from '@/routes/profile';
import { edit as security } from '@/routes/security';
import { index as tags } from '@/routes/tags';
import { index as widgets } from '@/routes/widgets';
import { clearAppCaches } from '@/stint/pwa';
import { useStint } from '@/stint/store';

const links = [
    { title: 'Account', href: account() },
    { title: 'Security', href: security() },
    { title: 'Tags', href: tags() },
    { title: 'Widgets', href: widgets() },
    { title: 'Appearance', href: appearance() },
];

const { currentUrl, isCurrentUrl } = useCurrentUrl();
const menu = useTemplateRef('menu');

// On a phone the menu is wider than the screen: bring the current item into view.
async function showCurrent() {
    await nextTick();
    const item = menu.value?.querySelector<HTMLElement>('[aria-current]');

    if (menu.value && item) {
        menu.value.scrollLeft =
            item.offsetLeft - (menu.value.clientWidth - item.offsetWidth) / 2;
    }
}

onMounted(showCurrent);
watch(currentUrl, showCurrent);

const stint = useStint();
const leaving = ref(false);

function logOut() {
    if (stint.pending.value > 0) {
        toast.warning('Some changes are still waiting for a connection', {
            description:
                'They wait on this device and are sent the next time you log in here.',
            action: { label: 'Log out anyway', onClick: leave },
        });

        return;
    }

    leave();
}

function leave() {
    router.post(
        logout.url(),
        {},
        {
            onStart: () => (leaving.value = true),
            onFinish: () => (leaving.value = false),
            onSuccess: () => {
                clearAppCaches();
                // A full page load, so nothing of this account stays in memory.
                window.location.replace(login.url());
            },
        },
    );
}
</script>

<template>
    <div class="pt-5 sm:pt-8">
        <div class="flex items-center justify-between gap-4">
            <h1 class="font-display text-3xl font-semibold tracking-tight">
                Settings
            </h1>
            <Button
                variant="ghost"
                class="-mr-3 h-11 text-muted-foreground"
                :disabled="leaving"
                data-test="log-out"
                @click="logOut"
            >
                Log out
            </Button>
        </div>

        <nav
            ref="menu"
            class="relative -mx-5 mt-4 [scrollbar-width:none] overflow-x-auto px-5 pb-1 [&::-webkit-scrollbar]:hidden"
            aria-label="Settings"
        >
            <ul class="flex w-max min-w-full gap-6 border-b">
                <li v-for="link in links" :key="link.title">
                    <Link
                        :href="link.href"
                        :aria-current="
                            isCurrentUrl(link.href) ? 'page' : undefined
                        "
                        class="relative flex min-h-12 items-center rounded-t-md font-medium text-muted-foreground transition-colors outline-none after:absolute after:inset-x-0 after:-bottom-[2px] after:h-[3px] after:rounded-full hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset aria-[current]:text-foreground aria-[current]:after:bg-foreground"
                    >
                        {{ link.title }}
                    </Link>
                </li>
            </ul>
        </nav>

        <div class="mt-8 max-w-xl space-y-12">
            <slot />
        </div>
    </div>
</template>
