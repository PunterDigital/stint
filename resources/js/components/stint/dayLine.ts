import {
    dayBounds,
    formatTime,
    fromLocalInput,
    toIso,
    toLocalInput,
} from '@/stint/time';
import type { Stint } from '@/stint/types';

export type DayBlock = {
    stint: Stint;
    /** Percent of the line. */
    left: number;
    width: number;
    running: boolean;
};

export type DayLineLayout = {
    blocks: DayBlock[];
    labels: { text: string; left: number }[];
    /** Where now is, or null when it's outside this day. */
    now: number | null;
};

const HOUR = 3_600_000;

/** Wall-clock hour of the day as a moment. 24 is the next midnight. */
function hourMs(day: string, hour: number, timezone: string): number {
    return Date.parse(
        hour >= 24
            ? dayBounds(day, timezone).end
            : fromLocalInput(
                  `${day}T${String(hour).padStart(2, '0')}:00`,
                  timezone,
              ),
    );
}

/** One local day: which hours to show, and where each stint sits in them. */
export function layoutDay(
    stints: Stint[],
    day: string,
    timezone: string,
    nowMs: number,
): DayLineLayout {
    const bounds = dayBounds(day, timezone);
    const dayStart = Date.parse(bounds.start);
    const dayEnd = Date.parse(bounds.end);
    const inDay = nowMs >= dayStart && nowMs < dayEnd;

    // Work that runs past midnight is cut at the edges of this day.
    const spans = stints
        .map((stint) => ({
            stint,
            from: Math.max(dayStart, Date.parse(stint.started_at)),
            to: Math.min(
                dayEnd,
                stint.ended_at === null ? nowMs : Date.parse(stint.ended_at),
            ),
        }))
        .filter(({ from, to }) => from < dayEnd && to >= dayStart)
        .map((span) => ({ ...span, to: Math.max(span.from, span.to) }))
        .sort((a, b) => a.from - b.from);

    const hourOf = (ms: number): number =>
        ms >= dayEnd
            ? 24
            : Number(toLocalInput(toIso(ms), timezone).slice(11, 13));
    const earliest = spans.length > 0 ? spans[0].from : Infinity;
    const latest = Math.max(
        ...spans.map(({ to }) => to),
        inDay ? nowMs : -Infinity,
    );

    // A quarter of an hour of line on both sides, so no block touches an end.
    const firstHour = Number.isFinite(earliest)
        ? Math.min(8, hourOf(Math.max(dayStart, earliest - HOUR / 4)))
        : 8;
    const lastHour = Number.isFinite(latest)
        ? Math.max(18, Math.min(24, hourOf(latest + HOUR / 4) + 1))
        : 18;

    const start = hourMs(day, firstHour, timezone);
    const end = hourMs(day, lastHour, timezone);
    const at = (ms: number): number =>
        Math.min(100, Math.max(0, ((ms - start) / (end - start)) * 100));

    const hours = lastHour - firstHour;
    const step = [2, 3, 4, 6].find((n) => hours / n <= 6) ?? 6;
    const labels = [];

    for (let hour = firstHour; hour <= lastHour; hour += step) {
        const ms = hourMs(day, hour, timezone);

        labels.push({
            text: hour === 24 ? '24:00' : formatTime(toIso(ms), timezone),
            left: at(ms),
        });
    }

    return {
        blocks: spans.map(({ stint, from, to }) => ({
            stint,
            left: at(from),
            width: at(to) - at(from),
            running: stint.ended_at === null,
        })),
        labels,
        now: inDay ? at(nowMs) : null,
    };
}
