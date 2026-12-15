import { router } from '@inertiajs/vue3';
import { computed, readonly, shallowRef } from 'vue';
import { toast } from 'vue-sonner';
import type { TagColor } from './types';

// Everything that makes Stint an installable app: the service worker, the install
// offer, the colour of the phone's status bar and what happens without a connection.

/** Chrome and Edge only; TypeScript's DOM types don't have it. */
interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const offer = shallowRef<BeforeInstallPromptEvent | null>(null);
const standalone = shallowRef(false);

/** The browser will show its install question when asked. */
export const canInstall = computed(() => offer.value !== null);
/** Stint is running as an app right now, not in a browser tab. */
export const isInstalled = readonly(standalone);

export async function install(): Promise<void> {
    const event = offer.value;

    if (!event) {
        return;
    }

    // Each event can be used once, whatever the answer is.
    offer.value = null;
    await event.prompt();
}

/** Called once from app.ts, before the first page renders. */
export function initPwa(): void {
    const display = window.matchMedia('(display-mode: standalone)');
    const readDisplay = () => {
        standalone.value =
            display.matches ||
            (navigator as { standalone?: boolean }).standalone === true;
    };
    readDisplay();
    display.addEventListener('change', readDisplay);

    // Stops the browser's own banner: Settings > Widgets offers it instead.
    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        offer.value = event as BeforeInstallPromptEvent;
    });
    window.addEventListener('appinstalled', () => {
        offer.value = null;
    });

    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker
                .register(`/sw.js?v=${__SW_VERSION__}`)
                .catch(() => {
                    // Private windows may refuse it. Stint works without.
                });
        });
    }

    // Changing page inside the app is a background request, so the offline page
    // can't show: say it instead of doing nothing.
    router.on('networkError', () => {
        toast.error('No connection', {
            id: 'no-connection',
            description:
                'Starting and stopping still work on the Timer page. Other pages need a connection.',
        });

        return false;
    });

    // The theme is a class on <html>, changed by the settings page or the system.
    new MutationObserver(paintStatusBar).observe(document.documentElement, {
        attributeFilter: ['class'],
    });
}

let tone: TagColor | null = null;

/** Match the phone's status bar to the painted timer page; null for the plain background. */
export function setStatusBarTone(color: TagColor | null): void {
    tone = color;
    paintStatusBar();
}

function paintStatusBar(): void {
    const name = tone ? `--c-${tone}` : '--background';
    const color = getComputedStyle(document.documentElement)
        .getPropertyValue(name)
        .trim();

    if (!color) {
        return;
    }

    document
        .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
        .forEach((meta) => {
            meta.content = color;
        });
}

/** On log out: nothing from this account's visits stays in the service worker. */
export function clearAppCaches(): void {
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.controller?.postMessage('clear');
    }
}
