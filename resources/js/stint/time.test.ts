import { describe, expect, it } from 'vite-plus/test';
import {
    currentZoneName,
    addDays,
    dayBounds,
    formatClock,
    formatDay,
    formatDuration,
    formatMinutes,
    formatTime,
    fromLocalInput,
    localDay,
    stintSeconds,
    toLocalInput,
} from './time';

const LONDON = 'Europe/London';

describe('lengths', () => {
    it.each([
        [0, '0:00'],
        [247, '4:07'],
        [3599.9, '59:59'],
        [3847, '1:04:07'],
        [-5, '0:00'],
    ])('clock %s', (seconds, text) => {
        expect(formatClock(seconds)).toBe(text);
    });

    it.each([
        [0, 'under 1 min'],
        [59, 'under 1 min'],
        [60, '1 min'],
        [24 * 60 + 59, '24 min'],
        [3600, '1 h'],
        [3900, '1 h 05 min'],
        [36_000, '10 h'],
    ])('duration %s', (seconds, text) => {
        expect(formatDuration(seconds)).toBe(text);
    });

    it('minutes', () => {
        expect(formatMinutes(0)).toBe('0 min');
        expect(formatMinutes(90)).toBe('1 h 30 min');
    });

    it('a running stint grows, a finished one does not, and neither is negative', () => {
        const started_at = '2026-12-15T09:00:00Z';
        const now = Date.parse('2026-12-15T09:10:00Z');

        expect(stintSeconds({ started_at, ended_at: null }, now)).toBe(600);
        expect(
            stintSeconds({ started_at, ended_at: '2026-12-15T09:01:00Z' }, now),
        ).toBe(60);
        expect(
            stintSeconds({ started_at, ended_at: null }, now - 3_600_000),
        ).toBe(0);
    });
});

describe('days', () => {
    it('belong to the time zone', () => {
        expect(localDay('2026-12-15T23:30:00Z', LONDON)).toBe('2026-12-15');
        expect(localDay('2026-12-15T23:30:00Z', 'Europe/Prague')).toBe(
            '2026-12-16',
        );
        expect(localDay('2026-12-15T04:00:00Z', 'America/New_York')).toBe(
            '2026-12-14',
        );
        expect(formatTime('2026-12-15T23:30:00Z', 'Europe/Prague')).toBe(
            '00:30',
        );
        expect(formatTime('2026-07-15T08:12:00Z', LONDON)).toBe('09:12');
    });

    it('reads', () => {
        const today = '2026-12-15';

        expect(formatDay(today, today)).toBe('Today');
        expect(formatDay('2026-12-14', today)).toBe('Yesterday');
        expect(formatDay('2026-12-08', today)).toBe('Tuesday 8 December');
        expect(formatDay('2025-12-08', today)).toBe('Monday 8 December 2025');
        expect(formatDay('2026-12-31', '2027-01-01')).toBe('Yesterday');
    });

    it('adds across months and leap days', () => {
        expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
        expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    });

    it('are 23 and 25 hours long when the clocks change', () => {
        expect(dayBounds('2026-12-15', LONDON)).toEqual({
            start: '2026-12-15T00:00:00Z',
            end: '2026-12-16T00:00:00Z',
        });
        expect(dayBounds('2026-03-29', LONDON)).toEqual({
            start: '2026-03-29T00:00:00Z',
            end: '2026-03-29T23:00:00Z',
        });
        expect(dayBounds('2026-10-25', LONDON)).toEqual({
            start: '2026-10-24T23:00:00Z',
            end: '2026-10-26T00:00:00Z',
        });
    });

    it('can start at one in the morning', () => {
        // Beirut's clocks go from 00:00 to 01:00.
        const { start } = dayBounds('2026-03-29', 'Asia/Beirut');

        expect(formatTime(start, 'Asia/Beirut')).toBe('01:00');
        expect(localDay(start, 'Asia/Beirut')).toBe('2026-03-29');
    });

    it('fall back to UTC for a zone this browser does not know', () => {
        expect(localDay('2026-12-15T23:30:00Z', 'Mars/Base')).toBe(
            '2026-12-15',
        );
    });
});

describe('datetime-local inputs', () => {
    it('go there and back', () => {
        for (const zone of [
            LONDON,
            'America/New_York',
            'Asia/Kolkata',
            'Pacific/Auckland',
            'Australia/Lord_Howe',
        ]) {
            for (let hour = 0; hour < 24 * 365; hour += 7) {
                const iso = new Date(Date.UTC(2026, 0, 1) + hour * 3_600_000)
                    .toISOString()
                    .replace('.000', '');
                const shown = toLocalInput(iso, zone);

                expect(toLocalInput(fromLocalInput(shown, zone), zone)).toBe(
                    shown,
                );
            }
        }

        expect(toLocalInput('2026-07-15T08:12:40Z', LONDON)).toBe(
            '2026-07-15T09:12',
        );
        expect(fromLocalInput('2026-07-15T09:12', LONDON)).toBe(
            '2026-07-15T08:12:00Z',
        );
    });

    it('move a time in the spring gap on by the gap', () => {
        const iso = fromLocalInput('2026-03-29T01:30', LONDON);

        expect(iso).toBe('2026-03-29T01:30:00Z');
        expect(formatTime(iso, LONDON)).toBe('02:30');
        expect(fromLocalInput('2026-03-29T00:59', LONDON)).toBe(
            '2026-03-29T00:59:00Z',
        );
        expect(fromLocalInput('2026-03-29T02:00', LONDON)).toBe(
            '2026-03-29T01:00:00Z',
        );
    });

    it('take the first of the two 01:30s, unless the stored one was the second', () => {
        const first = '2026-10-25T00:30:00Z';
        const second = '2026-10-25T01:30:12Z';

        expect(fromLocalInput('2026-10-25T01:30', LONDON)).toBe(first);
        expect(fromLocalInput('2026-10-25T01:30', LONDON, second)).toBe(second);
        expect(fromLocalInput('2026-10-25T01:31', LONDON, second)).toBe(
            '2026-10-25T00:31:00Z',
        );
        expect(fromLocalInput('2026-10-25T02:00', LONDON)).toBe(
            '2026-10-25T02:00:00Z',
        );
    });

    it('give nothing for an empty or half filled input', () => {
        expect(fromLocalInput('', LONDON)).toBe('');
        expect(fromLocalInput('T09:12', LONDON)).toBe('');
    });
});

it('currentZoneName translates names the server may not know', () => {
    expect(currentZoneName('Asia/Calcutta')).toBe('Asia/Kolkata');
    expect(currentZoneName('Europe/London')).toBe('Europe/London');
});
