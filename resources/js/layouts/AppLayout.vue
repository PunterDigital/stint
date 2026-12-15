<script setup lang="ts">
import { Link, usePage } from '@inertiajs/vue3';
import { ChartNoAxesGantt, Settings, Timer } from '@lucide/vue';
import { refDebounced } from '@vueuse/core';
import { computed, onMounted, onUnmounted, watch } from 'vue';
import AppLogoIcon from '@/components/AppLogoIcon.vue';
import { isPageUndo } from '@/components/stint/keyboard';
import { latestUndo } from '@/components/stint/notify';
import RunningBar from '@/components/stint/RunningBar.vue';
import { Toaster } from '@/components/ui/sonner';
import { useCurrentUrl } from '@/composables/useCurrentUrl';
import { home } from '@/routes';
import { index as history } from '@/routes/history';
import { edit as settings } from '@/routes/profile';
import { toneStyle } from '@/stint/colors';
import { setStatusBarTone } from '@/stint/pwa';
import { useStint } from '@/stint/store';

const page = usePage();
const stint = useStint();

// Before the first render, so the clock is right from the first frame.
watch(
    () => page.props.stint,
    (state) => {
        if (state) {
            stint.hydrate(state);
        }
    },
    { immediate: true },
);

const { currentUrl } = useCurrentUrl();
const onTimer = computed(() => currentUrl.value === '/');

// The one loud moment: while something runs, the timer page is that stint's colour.
const painted = computed(() => onTimer.value && stint.running.value !== null);
const color = computed(() => stint.colorOf(stint.running.value?.tags ?? []));
const tone = computed(() => toneStyle(color.value));

watch(
    () => (painted.value ? color.value : null),
    (shown) => setStatusBarTone(shown),
    { immediate: true },
);
onUnmounted(() => setStatusBarTone(null));

// Saving takes a moment every time; only a change that can't be sent is worth a word.
const waiting = computed(() => stint.pending.value > 0);
const stillWaiting = refDebounced(waiting, 3000);

function onKeydown(event: KeyboardEvent) {
    if (latestUndo.value && isPageUndo(event)) {
        event.preventDefault();
        latestUndo.value.run();
    }
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => window.removeEventListener('keydown', onKeydown));

const links = computed(() => [
    { title: 'Timer', href: home(), icon: Timer, active: onTimer.value },
    {
        title: 'History',
        href: history(),
        icon: ChartNoAxesGantt,
        active: currentUrl.value.startsWith('/history'),
    },
    {
        title: 'Settings',
        href: settings(),
        icon: Settings,
        active: currentUrl.value.startsWith('/settings'),
    },
]);
</script>

<template>
    <div
        class="flex min-h-svh flex-col transition-colors duration-500 [--gutter:min(1.25rem,7.5vw)] [--nav:calc(min(3.5rem,72px)+1px)]"
        :class="painted ? 'bg-tone text-white' : 'bg-background'"
        :style="tone"
        :data-painted="painted"
    >
        <header
            class="mx-auto flex w-full max-w-3xl items-center justify-between px-(--gutter) pt-[max(1rem,env(safe-area-inset-top))] pb-2"
        >
            <Link
                :href="home()"
                class="flex items-center gap-2 rounded-md font-display text-lg font-semibold tracking-tight"
            >
                <AppLogoIcon
                    class="size-7"
                    :class="painted ? 'text-white' : 'text-primary'"
                />
                Stint
            </Link>

            <p
                role="status"
                class="ml-auto px-4 text-right text-sm font-medium"
                :class="painted ? 'text-white' : 'text-muted-foreground'"
                data-test="waiting"
            >
                <template v-if="waiting && stillWaiting">
                    Waiting for a connection
                </template>
            </p>

            <nav class="hidden gap-1 sm:flex" aria-label="Main">
                <Link
                    v-for="link in links"
                    :key="link.title"
                    :href="link.href"
                    :aria-current="link.active ? 'page' : undefined"
                    class="rounded-full px-4 py-2 text-sm font-medium transition-colors"
                    :class="
                        painted
                            ? 'text-white hover:bg-black/10 aria-[current]:bg-black/20'
                            : 'text-muted-foreground hover:bg-secondary hover:text-foreground aria-[current]:bg-secondary aria-[current]:text-foreground'
                    "
                >
                    {{ link.title }}
                </Link>
            </nav>
        </header>

        <RunningBar v-if="!onTimer" />

        <main
            class="mx-auto flex w-full max-w-3xl flex-1 flex-col px-(--gutter) pb-28 sm:pb-12"
        >
            <slot />
        </main>

        <nav
            class="fixed inset-x-0 bottom-0 z-40 flex border-t pb-[env(safe-area-inset-bottom)] transition-colors duration-500 sm:hidden"
            :class="
                painted
                    ? 'border-white/20 bg-tone text-white'
                    : 'border-border bg-card'
            "
            aria-label="Main"
        >
            <Link
                v-for="link in links"
                :key="link.title"
                :href="link.href"
                :aria-current="link.active ? 'page' : undefined"
                class="flex h-[calc(var(--nav)-1px)] flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium"
                :class="
                    painted
                        ? 'text-white aria-[current]:bg-black/20'
                        : 'text-muted-foreground aria-[current]:text-primary dark:aria-[current]:text-foreground'
                "
            >
                <component
                    :is="link.icon"
                    class="size-[min(1.25rem,24px)]"
                    aria-hidden="true"
                />
                {{ link.title }}
            </Link>
        </nav>

        <Toaster position="top-center" expand />
    </div>
</template>
