import { router } from '@inertiajs/vue3';

/**
 * After logging out, Back asks the server for a page that is closed now and gets the log-in
 * page. When that one is on the screen already, Inertia sees nothing new and leaves the closed
 * page's address in the address bar. This puts the address of the page that shows there.
 */
export function keepAddressRight(): void {
    router.on('success', (event) => {
        const shown = new URL(event.detail.page.url, window.location.href);
        const { pathname, search } = window.location;

        if (shown.pathname + shown.search !== pathname + search) {
            window.history.replaceState(window.history.state, '', shown.href);
        }
    });
}
