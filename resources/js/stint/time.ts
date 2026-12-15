import type { Stint } from './types';

// Times travel as UTC ISO strings to the second; days are local "2026-12-15" strings.

const DAY = 86_400_000;

const pad = (n: number): string => String(n).padStart(2, '0');

/** UTC ISO string without milliseconds, the way the server writes them. */
export function toIso(ms: number): string {
    return `${new Date(ms).toISOString().slice(0, 19)}Z`;
}

/** The running clock: "4:07", "1:04:07". */
export function formatClock(seconds: number): string {
    const total = Math.max(0, Math.floor(seconds));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;

    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** "24 min", "1 h", "1 h 05 min". */
export function formatMinutes(minutes: number): string {
    const total = Math.max(0, Math.floor(minutes));
    const h = Math.floor(total / 60);
    const m = total % 60;

    if (h === 0) {
        return `${m} min`;
    }

    return m === 0 ? `${h} h` : `${h} h ${pad(m)} min`;
}

/** "under 1 min", "24 min", "1 h 05 min". Whole minutes passed, like the clock shows. */
export function formatDuration(seconds: number): string {
    return seconds < 60 ? 'under 1 min' : formatMinutes(seconds / 60);
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function wallFormatter(timeZone: string): Intl.DateTimeFormat {
    const known = formatters.get(timeZone);

    if (known) {
        return known;
    }

    const options: Intl.DateTimeFormatOptions = {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
    };
    let formatter: Intl.DateTimeFormat;

    try {
        formatter = new Intl.DateTimeFormat('en-GB', { ...options, timeZone });
    } catch {
        // The server can know a newer zone name than this browser does.
        formatter = new Intl.DateTimeFormat('en-GB', {
            ...options,
            timeZone: 'UTC',
        });
    }

    formatters.set(timeZone, formatter);

    return formatter;
}

/** What the wall clock shows at this moment, written as if it were UTC. */
function wallMs(ms: number, timeZone: string): number {
    const parts: Record<string, number> = {};

    for (const { type, value } of wallFormatter(timeZone).formatToParts(ms)) {
        parts[type] = Number(value);
    }

    return Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second,
    );
}

/**
 * The moment a wall clock shows this. In the spring gap the time moves on by the gap
 * (01:30 becomes 02:30); in the autumn repeated hour it's the first of the two.
 */
function fromWall(wall: number, timeZone: string): number {
    const offsetAt = (ms: number): number => wallMs(ms, timeZone) - ms;
    const before = offsetAt(wall - DAY);
    const candidates = [wall - before, wall - offsetAt(wall + DAY)]
        .filter((ms) => wallMs(ms, timeZone) === wall)
        .sort((a, b) => a - b);

    return candidates[0] ?? wall - before;
}

/** The local day of a moment: "2026-12-15". */
export function localDay(iso: string, timeZone: string): string {
    return toIso(wallMs(Date.parse(iso), timeZone)).slice(0, 10);
}

/** "09:12". */
export function formatTime(iso: string, timeZone: string): string {
    return toIso(wallMs(Date.parse(iso), timeZone)).slice(11, 16);
}

/** "2026-12-15T09:12", the value of a datetime-local input. */
export function toLocalInput(iso: string, timeZone: string): string {
    return toIso(wallMs(Date.parse(iso), timeZone)).slice(0, 16);
}

/**
 * The moment a datetime-local input means; '' when the input is empty or incomplete.
 * Pass the stored time as `original` when editing: an untouched field then keeps its
 * seconds, and the right one of the two 01:30s when the clocks go back.
 */
export function fromLocalInput(
    value: string,
    timeZone: string,
    original?: string | null,
): string {
    const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/.exec(
        value,
    );

    if (!match) {
        return '';
    }

    if (original && toLocalInput(original, timeZone) === value.slice(0, 16)) {
        return original;
    }

    const [year, month, day, hour, minute, second] = match
        .slice(1)
        .map((part) => Number(part ?? 0));

    return toIso(
        fromWall(
            Date.UTC(year, month - 1, day, hour, minute, second),
            timeZone,
        ),
    );
}

/** "2026-12-31" + 1 = "2027-01-01". */
export function addDays(day: string, n: number): string {
    return toIso(Date.parse(`${day}T00:00:00Z`) + n * DAY).slice(0, 10);
}

const dayParts = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
});

/** "Today", "Yesterday", "Tuesday 8 December", "Monday 8 December 2025". */
export function formatDay(day: string, today: string): string {
    if (day === today) {
        return 'Today';
    }

    if (day === addDays(today, -1)) {
        return 'Yesterday';
    }

    // Put together by hand: browsers disagree on the comma after the weekday.
    const parts = dayParts.formatToParts(Date.parse(`${day}T00:00:00Z`));
    const part = (type: Intl.DateTimeFormatPartTypes): string =>
        parts.find((p) => p.type === type)?.value ?? '';
    const text = `${part('weekday')} ${part('day')} ${part('month')}`;

    return day.slice(0, 4) === today.slice(0, 4)
        ? text
        : `${text} ${Number(day.slice(0, 4))}`;
}

/** How long a stint took, or has been going at `nowMs`. */
export function stintSeconds(
    stint: Pick<Stint, 'started_at' | 'ended_at'>,
    nowMs: number,
): number {
    const end = stint.ended_at === null ? nowMs : Date.parse(stint.ended_at);

    return Math.max(0, Math.floor((end - Date.parse(stint.started_at)) / 1000));
}

/** First moment of a local day and of the next one (23 or 25 hours apart on a clock change). */
export function dayBounds(
    day: string,
    timeZone: string,
): { start: string; end: string } {
    const midnight = (d: string): string =>
        toIso(fromWall(Date.parse(`${d}T00:00:00Z`), timeZone));

    return { start: midnight(day), end: midnight(addDays(day, 1)) };
}

/**
 * Chrome and Safari still report these by their old names, and Ubuntu's PHP doesn't know
 * those (they are in a package of their own), so the server would refuse them.
 */
const RENAMED_ZONES: Record<string, string> = {
    'Africa/Asmera': 'Africa/Asmara',
    'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
    'America/Catamarca': 'America/Argentina/Catamarca',
    'America/Coral_Harbour': 'America/Atikokan',
    'America/Cordoba': 'America/Argentina/Cordoba',
    'America/Godthab': 'America/Nuuk',
    'America/Indianapolis': 'America/Indiana/Indianapolis',
    'America/Jujuy': 'America/Argentina/Jujuy',
    'America/Louisville': 'America/Kentucky/Louisville',
    'America/Mendoza': 'America/Argentina/Mendoza',
    'Asia/Calcutta': 'Asia/Kolkata',
    'Asia/Katmandu': 'Asia/Kathmandu',
    'Asia/Rangoon': 'Asia/Yangon',
    'Asia/Saigon': 'Asia/Ho_Chi_Minh',
    'Atlantic/Faeroe': 'Atlantic/Faroe',
    'Europe/Kiev': 'Europe/Kyiv',
    'Pacific/Enderbury': 'Pacific/Kanton',
    'Pacific/Ponape': 'Pacific/Pohnpei',
    'Pacific/Truk': 'Pacific/Chuuk',
};

export const currentZoneName = (timeZone: string): string =>
    RENAMED_ZONES[timeZone] ?? timeZone;
