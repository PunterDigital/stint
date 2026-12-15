import { addDays, fromLocalInput, localDay, toIso } from '@/stint/time';
import type { Stint } from '@/stint/types';

// "17:40" typed into a time field says no day. These pick the one that is meant.

const onDay = (day: string, time: string, timezone: string): string =>
    fromLocalInput(`${day}T${time}`, timezone);

/** The first 17:40 after a moment: when a forgotten timer should have stopped. */
export function firstTimeAfter(
    iso: string,
    time: string,
    timezone: string,
): string {
    const day = localDay(iso, timezone);
    const same = onDay(day, time, timezone);

    return Date.parse(same) > Date.parse(iso)
        ? same
        : onDay(addDays(day, 1), time, timezone);
}

const LAST_NIGHT = 12 * 3_600_000;

/**
 * 17:40 as the time something really started: today's, or just after midnight last night's.
 * Null when it's still to come. Taking that for yesterday would make a 23-hour timer.
 */
export function startedAtTime(
    nowIso: string,
    time: string,
    timezone: string,
): string | null {
    const now = Date.parse(nowIso);
    const day = localDay(nowIso, timezone);
    const today = onDay(day, time, timezone);

    if (Date.parse(today) <= now) {
        return today;
    }

    const yesterday = onDay(addDays(day, -1), time, timezone);

    return now - Date.parse(yesterday) < LAST_NIGHT ? yesterday : null;
}

/**
 * Where a stint ends when the next one started at `to`: there, but never before its own
 * start. Null when it had already ended by then.
 */
export function endBefore(
    stint: Pick<Stint, 'started_at' | 'ended_at'>,
    to: string,
): string | null {
    // The server refuses an end at the very start.
    const end = Math.max(Date.parse(to), Date.parse(stint.started_at) + 1000);

    return stint.ended_at !== null && end < Date.parse(stint.ended_at)
        ? toIso(end)
        : null;
}
