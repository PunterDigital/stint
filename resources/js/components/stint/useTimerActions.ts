import { forgetChange, noteChange } from '@/components/stint/history/changes';
import { problemText } from '@/components/stint/history/errors';
import { endBefore } from '@/components/stint/clockTime';
import { dismissNotices, notify } from '@/components/stint/notify';
import { ApiError } from '@/stint/api';
import { findKnown } from '@/stint/match';
import { useStint } from '@/stint/store';
import { formatDuration, formatTime, stintSeconds, toIso } from '@/stint/time';
import type { StartInput, Stint } from '@/stint/types';

/** Waiting for a connection is no failure, so what lands here is the server's refusal. */
function orSay(saving: Promise<void>): void {
    saving.catch((error: unknown) => {
        notify('That didn’t work', { description: problemText(error) });
    });
}

/** Start, stop, move and throw away, each with a way back. */
export function useTimerActions() {
    const store = useStint();

    /** Starts it, ending what runs. Says so when it wasn't a plain tap or Enter. */
    function begin(input: StartInput): Stint {
        const replaced = store.running.value;

        dismissNotices();
        const started = store.start(input);

        if (input.source === 'voice' || replaced) {
            notify(`Started ${started.title}`, {
                undo: { run: () => undoStart(started, replaced) },
            });
        }

        return started;
    }

    function undoStart(started: Stint, replaced: Stint | null): void {
        dismissNotices();

        // Not one after the other: without a connection the first never answers, and both
        // are kept and sent in this order anyway.
        orSay(store.remove(started));

        if (replaced && !store.running.value) {
            orSay(store.update(replaced.id, { ended_at: null }));
        }
    }

    function stop(endedAt?: string): void {
        const stopped = store.stop(endedAt);

        if (!stopped) {
            return;
        }

        dismissNotices();

        const took = formatDuration(stintSeconds(stopped, Date.now()));
        const usual = findKnown(store.known.value, stopped.title)?.typical;

        notify(`Stopped ${stopped.title} after ${took}`, {
            description: usual ? `Usually ${formatDuration(usual)}` : undefined,
            undo: {
                label: 'Carry on',
                run: () => {
                    if (!store.running.value) {
                        orSay(store.update(stopped.id, { ended_at: null }));
                    }
                },
            },
        });
    }

    /**
     * Deletes a stint, with Undo. One that was running comes back running, or, when
     * something else runs by then, as if it had been stopped when it was thrown away.
     */
    function throwAway(stint: Stint, verb: 'Deleted' | 'Discarded'): void {
        const stopped: Stint = {
            ...stint,
            ended_at:
                stint.ended_at ??
                toIso(
                    Math.max(Date.now(), Date.parse(stint.started_at) + 1000),
                ),
        };

        dismissNotices();
        noteChange(stint.id, null);
        store.remove(stint).catch((error: unknown) => {
            noteChange(stint.id, stint);
            notify(`${stint.title} couldn’t be deleted`, {
                description: problemText(error),
            });
        });

        const putBack = async (back: Stint): Promise<void> => {
            noteChange(stint.id, back);

            try {
                await store.restore(back);
            } catch (error) {
                // Another device started something that this one hasn't heard of.
                if (
                    back.ended_at === null &&
                    error instanceof ApiError &&
                    error.status === 409
                ) {
                    return putBack(stopped);
                }

                noteChange(stint.id, null);
                notify(`${stint.title} couldn’t be put back`, {
                    description: problemText(error),
                });
            }
        };

        notify(`${verb} ${stint.title}`, {
            keep: true,
            undo: {
                run: () => void putBack(store.running.value ? stopped : stint),
            },
        });
    }

    function discard(): void {
        if (store.running.value) {
            throwAway(store.running.value, 'Discarded');
        }
    }

    /**
     * The running stint really started earlier. If it took over from another one, that one
     * ended earlier too, or the minutes between would count twice.
     */
    function moveStart(to: string): void {
        const current = store.running.value;

        if (!current) {
            return;
        }

        // Just after midnight the one before it is yesterday's.
        const previous = [...store.today.value, store.earlier.value].find(
            (stint) =>
                stint &&
                stint.id !== current.id &&
                stint.ended_at === current.started_at,
        );
        const end = previous && endBefore(previous, to);

        const move = (startedAt: string, endedAt: string | null): void => {
            if (previous && end) {
                forgetChange(previous.id);
                orSay(store.update(previous.id, { ended_at: endedAt }));
            }

            orSay(store.update(current.id, { started_at: startedAt }));
        };

        move(to, end ?? null);

        notify(`Started at ${formatTime(to, store.timezone.value)}`, {
            description:
                previous && end
                    ? `${previous.title} now ends at ${formatTime(end, store.timezone.value)}`
                    : undefined,
            undo: {
                run: () => move(current.started_at, current.started_at),
            },
        });
    }

    function setBox(planned_minutes: number | null): void {
        const current = store.running.value;

        if (current) {
            orSay(store.update(current.id, { planned_minutes }));
        }
    }

    return { begin, stop, discard, throwAway, moveStart, setBox };
}
