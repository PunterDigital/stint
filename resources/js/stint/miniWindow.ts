import { router } from '@inertiajs/vue3';
import { createApp, readonly, ref } from 'vue';
import type { App } from 'vue';
import MiniTimer from '@/components/stint/MiniTimer.vue';

// The timer in a small window that stays on top of everything (Document Picture-in-Picture,
// Chrome and Edge on a computer). It lives as long as this tab: changing page inside Stint
// keeps it, a reload closes it, because a browser only opens one after a click.

type PictureInPicture = {
    requestWindow: (options: {
        width: number;
        height: number;
    }) => Promise<Window>;
};

const api = (): PictureInPicture | undefined =>
    typeof window === 'undefined'
        ? undefined
        : (window as { documentPictureInPicture?: PictureInPicture })
              .documentPictureInPicture;

const isOpen = ref(false);

let view: Window | null = null;
let app: App | null = null;
let theme: MutationObserver | null = null;

/** The page's own stylesheets, and the class on <html> that makes it light or dark. */
function copyLook(to: Document): void {
    document
        .querySelectorAll('style, link[rel="stylesheet"]')
        .forEach((node) => to.head.append(to.importNode(node, true)));

    const copyTheme = () => {
        to.documentElement.className = document.documentElement.className;
        to.documentElement.style.cssText =
            document.documentElement.style.cssText;
    };
    copyTheme();
    theme = new MutationObserver(copyTheme);
    theme.observe(document.documentElement, {
        attributeFilter: ['class', 'style'],
    });

    to.documentElement.lang = document.documentElement.lang;
    to.body.className = document.body.className;
    to.title = 'Stint';
}

/** However it closes: its own X, the button here, signing out or leaving the page. */
function tidy(): void {
    app?.unmount();
    theme?.disconnect();
    app = null;
    theme = null;
    view = null;
    isOpen.value = false;
}

function close(): void {
    const closing = view;
    tidy();
    closing?.close();
}

/** Straight from a click, or the browser refuses. */
async function open(): Promise<void> {
    const pictureInPicture = api();

    if (!pictureInPicture || view) {
        return;
    }

    try {
        view = await pictureInPicture.requestWindow({
            width: 320,
            height: 190,
        });
    } catch {
        // Switched off in the browser's settings, or a second click was faster.
        return;
    }

    copyLook(view.document);
    const root = view.document.createElement('div');
    view.document.body.append(root);
    app = createApp(MiniTimer, { view });
    app.mount(root);
    view.addEventListener('pagehide', tidy);
    isOpen.value = true;
}

if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', close);

    router.on('navigate', ({ detail }) => {
        // Signed out: nothing of the account stays on the screen.
        if (!detail.page.props.auth?.user) {
            close();
        }
    });
}

export const miniWindow = {
    supported: (): boolean => api() !== undefined,
    isOpen: readonly(isOpen),
    toggle: (): void => {
        if (view) {
            close();
        } else {
            void open();
        }
    },
};
