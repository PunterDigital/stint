import { computed, shallowRef } from 'vue';
import { toast } from 'vue-sonner';

/** Long enough to look up, see what happened and reach for the button. */
export const UNDO_MS = 12_000;

type Undo = { label: string; run: () => void; at: number };
type Notice = { id: string; undo: Undo | null; keep: boolean };

/** What's on the screen, oldest first. */
const notices = shallowRef<Notice[]>([]);
let count = 0;

const drop = (id: string): void => {
    notices.value = notices.value.filter((notice) => notice.id !== id);
};

/** What Cmd/Ctrl+Z would do, and the mini window's Undo button. */
export const latestUndo = computed(
    () => notices.value.findLast((notice) => notice.undo)?.undo ?? null,
);

/**
 * Something started or stopped: what the messages offered is about the moment before.
 * A thrown-away stint can still come back, whatever runs now.
 */
export function dismissNotices(): void {
    for (const { id } of notices.value.filter((notice) => !notice.keep)) {
        toast.dismiss(id);
        drop(id);
    }
}

/** A short message at the top of the screen, with at most one button. */
export function notify(
    text: string,
    options: {
        description?: string;
        duration?: number;
        action?: { label: string; run: () => void };
        /** Like `action`, and Cmd/Ctrl+Z does it too. */
        undo?: { label?: string; run: () => void };
        /** Stays right after something else starts or stops. */
        keep?: boolean;
    } = {},
): void {
    const { description, duration, action, undo, keep = false } = options;
    const id = `notice-${++count}`;

    const run = (what: () => void) => () => {
        toast.dismiss(id);
        drop(id);
        what();
    };
    const button = undo
        ? { label: undo.label ?? 'Undo', run: run(undo.run) }
        : action && { label: action.label, run: run(action.run) };

    notices.value = [
        ...notices.value,
        {
            id,
            keep,
            undo: undo && button ? { ...button, at: Date.now() } : null,
        },
    ];

    toast(text, {
        id,
        description,
        duration: duration ?? (button ? UNDO_MS : 5000),
        classes: {
            toast: 'max-w-[calc(100vw-2rem)]',
            // Grows with large text, as far as a phone has room for it.
            title: 'text-[min(0.875rem,4.5vw)]!',
            description: 'text-[min(0.8125rem,4.2vw)]!',
            actionButton:
                'h-auto! min-h-10 px-[min(1rem,4vw)]! py-1! text-[min(0.875rem,4.5vw)]! font-semibold!',
        },
        action: button && { label: button.label, onClick: button.run },
        onAutoClose: () => drop(id),
        onDismiss: () => drop(id),
    });
}
