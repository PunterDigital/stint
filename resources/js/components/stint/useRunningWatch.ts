import { computed, onMounted, ref, watch } from 'vue';
import { notify } from '@/components/stint/notify';
import { recall, remember } from '@/components/stint/remember';
import { useTimerActions } from '@/components/stint/useTimerActions';
import { useStint } from '@/stint/store';
import { formatClock, formatMinutes } from '@/stint/time';

/** The page's own title, put back when nothing runs. */
let pageTitle = '';
let written = '';

function writeTitle(clock: string | null): void {
    // Inertia writes the title again on every visit: what isn't ours is the page's.
    if (document.title !== written) {
        pageTitle = document.title;
    }

    if (clock !== null) {
        written = clock;
        document.title = clock;
    } else if (document.title === written && written !== '') {
        written = '';
        document.title = pageTitle;
    }
}

const canNotify = (): boolean =>
    typeof Notification !== 'undefined' &&
    // Phones only allow them through a service worker, with the tab open or not.
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

const permission = ref<NotificationPermission>('denied');
const declined = ref(false);

/**
 * The clock in the tab title, and one nudge when a box runs out. Every page has either the
 * timer or the running bar on it, and both call this.
 */
export function useRunningWatch(): void {
    const { running, elapsed } = useStint();
    const { stop } = useTimerActions();

    onMounted(() => {
        watch(
            [running, elapsed],
            () =>
                writeTitle(
                    running.value &&
                        `${formatClock(elapsed.value)} ${running.value.title}`,
                ),
            { immediate: true },
        );
    });

    // Only the moment of passing counts: opening a page long after it says nothing.
    watch(
        () => ({
            id: running.value?.id,
            box: running.value?.planned_minutes ?? null,
            elapsed: elapsed.value,
        }),
        (now, before) => {
            if (
                now.box === null ||
                now.id !== before.id ||
                now.box !== before.box ||
                before.elapsed >= now.box * 60 ||
                now.elapsed < now.box * 60 ||
                !running.value
            ) {
                return;
            }

            const text = `Time’s up: ${formatMinutes(now.box)}`;
            const description = `${running.value.title} is still running.`;

            notify(text, {
                description,
                duration: 15_000,
                action: { label: 'Stop', run: () => stop() },
            });
            showNotification(text, description, running.value.id);
        },
    );
}

function showNotification(text: string, body: string, tag: string): void {
    if (!canNotify() || Notification.permission !== 'granted') {
        return;
    }

    try {
        // The same tag, so two open tabs show one.
        const notification = new Notification(text, { body, tag });
        notification.onclick = () => {
            window.focus();
            notification.close();
        };
    } catch {
        // Some browsers have the class but refuse to make one.
    }
}

/** The question whether a box may also send a notification. Asked once, by a tap. */
export function useNotificationOffer() {
    onMounted(() => {
        permission.value = canNotify() ? Notification.permission : 'denied';
        declined.value = recall('notifications') === 'no';
    });

    const decline = () => {
        declined.value = true;
        remember('notifications', 'no');
    };

    return {
        offered: computed(
            () => permission.value === 'default' && !declined.value,
        ),
        accept: async () => {
            permission.value = await Notification.requestPermission();

            // Closing the browser's question counts as an answer too.
            if (permission.value === 'default') {
                decline();
            }
        },
    };
}
