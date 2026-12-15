import { addDays, formatDay, formatMinutes } from '@/stint/time';
import type { Stint } from '@/stint/types';

/** Fewer goes than this say too little to plan with. */
const ENOUGH_GOES = 3;

const LONGEST_BOX = 720;

export type BoxAdvice = { minutes: number; covered: number; of: number };

/** The shortest box, in steps of 5 minutes, that at least 80% of the last goes fit in. */
export function adviseBox(
    recent: readonly { seconds: number }[],
): BoxAdvice | null {
    if (recent.length < ENOUGH_GOES) {
        return null;
    }

    const sorted = recent.map((go) => go.seconds).sort((a, b) => a - b);
    const enough = sorted[Math.ceil(sorted.length * 0.8) - 1];
    const minutes = Math.min(Math.ceil(enough / 300) * 5, LONGEST_BOX);

    return {
        minutes,
        covered: sorted.filter((seconds) => seconds <= minutes * 60).length,
        of: sorted.length,
    };
}

/** How many finished stints had a box, and how many ended inside it. */
export function boxRecord(stints: readonly Stint[]): {
    boxed: number;
    fitted: number;
} {
    const boxed = stints.filter(
        (stint) => stint.planned_minutes !== null && stint.ended_at !== null,
    );

    return {
        boxed: boxed.length,
        fitted: boxed.filter(
            (stint) =>
                Date.parse(stint.ended_at ?? '') -
                    Date.parse(stint.started_at) <=
                // 30 min 40 s is shown as 30 min, so it fits a box of 30.
                ((stint.planned_minutes ?? 0) + 1) * 60_000 - 1000,
        ).length,
    };
}

/**
 * The small bars in the list are drawn against the task's own usual time, up to this many
 * times it. So the usual line is at one height in every row, whether that's 5 minutes or 5 hours.
 */
export const BAR_TOP = 2.5;

/** "20–55 min", "45 min – 1 h 10 min", or one time when they're all alike. */
export function formatRange(shortest: number, longest: number): string {
    const from = Math.max(1, Math.floor(shortest / 60));
    const to = Math.max(1, Math.floor(longest / 60));

    if (from === to) {
        return formatMinutes(from);
    }

    return to < 60
        ? `${from}–${formatMinutes(to)}`
        : `${formatMinutes(from)} – ${formatMinutes(to)}`;
}

const short = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
});

/** "Today", "Yesterday", "Tue 8 Dec", "8 Dec 2025". */
export function shortDay(day: string, today: string): string {
    if (day === today) {
        return 'Today';
    }

    if (day === addDays(today, -1)) {
        return 'Yesterday';
    }

    const parts = short.formatToParts(Date.parse(`${day}T00:00:00Z`));
    const part = (type: Intl.DateTimeFormatPartTypes): string =>
        parts.find((p) => p.type === type)?.value ?? '';
    const date = `${part('day')} ${part('month')}`;

    return day.slice(0, 4) === today.slice(0, 4)
        ? `${part('weekday')} ${date}`
        : `${date} ${day.slice(0, 4)}`;
}

/** A day in the middle of a sentence: "today", "Tuesday 8 December". */
export function dayInText(day: string, today: string): string {
    const text = formatDay(day, today);

    return text === 'Today' || text === 'Yesterday' ? text.toLowerCase() : text;
}
