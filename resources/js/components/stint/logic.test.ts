import { describe, expect, it } from 'vite-plus/test';
import type { KnownTask } from '@/stint/types';
import { endBefore, firstTimeAfter, startedAtTime } from './clockTime';
import { looksForgotten, minutesLeft, progressOf } from './progress';
import { changeDraft, emptyDraft, readDraft } from './taskDraft';

const known: KnownTask[] = [
    {
        key: 'write report',
        title: 'Write report',
        tags: ['admin'],
        goes: 3,
        typical: 2100,
        shortest: 1200,
        longest: 3000,
        recent: [],
        last_started_at: '2026-12-14T09:00:00Z',
    },
];
const read = (draft = emptyDraft()) => readDraft(draft, known, ['admin']);

describe('the draft', () => {
    it('brings the tags of a known task along', () => {
        expect(read(emptyDraft('write report')).tags).toEqual(['admin']);
        expect(read(emptyDraft('write report #deep')).tags).toEqual(['deep']);
        expect(read(emptyDraft('write letter')).tags).toEqual([]);
    });

    it('keeps a removed tag away', () => {
        const draft = changeDraft(read(emptyDraft('write report')), {
            tags: [],
        });

        expect(read(draft)).toEqual({
            title: 'Write report',
            tags: [],
            plannedMinutes: null,
        });
    });

    it('moves the typed time out of the text when another box is picked', () => {
        const draft = changeDraft(
            read(emptyDraft('clean kitchen #home for 30 min')),
            { plannedMinutes: 45 },
        );

        expect(draft.text).toBe('Clean kitchen');
        expect(read(draft)).toEqual({
            title: 'Clean kitchen',
            tags: ['home'],
            plannedMinutes: 45,
        });
    });

    it('adds tags typed after a change', () => {
        const draft = changeDraft(read(emptyDraft('run #a')), {});

        expect(read({ ...draft, text: 'Run #b' }).tags).toEqual(['a', 'b']);
    });
});

describe('progressOf', () => {
    it('keeps room after the end', () => {
        const { block, end, over } = progressOf(300, 600);

        expect(end).toBeCloseTo(88);
        expect(block).toBeCloseTo(44);
        expect(over).toBe(0);
    });

    it('passes the end, and then moves it left', () => {
        const some = progressOf(660, 600);
        expect(some.block).toBeCloseTo(some.end);
        expect(some.over).toBeGreaterThan(5);

        const double = progressOf(1200, 600);
        expect(double.end).toBeCloseTo(50);
        expect(double.block + double.over).toBeCloseTo(100);
    });

    it('marks the usual time unless it is far past the box', () => {
        expect(progressOf(0, 600, 900).usual).toBeCloseTo(88);
        expect(progressOf(0, 600, 300).usual).toBeCloseTo(44);
        expect(progressOf(0, 600, 7200).usual).toBeNull();
    });
});

it('minutesLeft counts the minute that is going', () => {
    expect(minutesLeft(0, 1500)).toBe(25);
    expect(minutesLeft(1, 1500)).toBe(25);
    expect(minutesLeft(61, 1500)).toBe(24);
    // A usual time of 38:30 is shown as 38 min.
    expect(minutesLeft(0, 2310)).toBe(38);
});

describe('looksForgotten', () => {
    it.each([
        ['over 4 hours', 14401, null, null, true],
        ['exactly 4 hours', 14400, null, null, false],
        ['3 times the usual but under an hour', 3000, 600, null, false],
        ['3 times the usual and over an hour', 3700, 1200, null, true],
        ['twice the usual', 7200, 3600, null, false],
        ['just after "Yes"', 15000, null, 14500, false],
        ['4 hours after "Yes"', 29000, null, 14500, true],
    ])('%s', (_, elapsed, usual, saidYesAt, expected) => {
        expect(looksForgotten(elapsed, usual, saidYesAt)).toBe(expected);
    });
});

describe('a time without a day', () => {
    const tz = 'Europe/Prague';

    it('stops on the same day, or the next morning', () => {
        const start = '2026-12-14T21:00:00Z'; // 22:00

        expect(firstTimeAfter(start, '23:15', tz)).toBe('2026-12-14T22:15:00Z');
        expect(firstTimeAfter(start, '01:30', tz)).toBe('2026-12-15T00:30:00Z');
    });

    it('started earlier today', () => {
        const now = '2026-12-15T10:35:00Z'; // 11:35

        expect(startedAtTime(now, '08:40', tz)).toBe('2026-12-15T07:40:00Z');
        expect(startedAtTime(now, '11:35', tz)).toBe(now);
    });

    it('refuses a time that is still to come', () => {
        const now = '2026-12-15T10:35:00Z'; // 11:35

        expect(startedAtTime(now, '11:55', tz)).toBeNull();
        expect(startedAtTime(now, '23:36', tz)).not.toBeNull();
        expect(startedAtTime(now, '23:35', tz)).toBeNull();
    });

    it('means last night just after midnight', () => {
        const now = '2026-12-14T23:10:00Z'; // 00:10

        expect(startedAtTime(now, '23:50', tz)).toBe('2026-12-14T22:50:00Z');
    });
});

describe('endBefore', () => {
    const stint = {
        started_at: '2026-12-15T09:00:00Z',
        ended_at: '2026-12-15T09:30:00Z',
    };

    it('moves the end back, but not before its own start', () => {
        expect(endBefore(stint, '2026-12-15T09:20:00Z')).toBe(
            '2026-12-15T09:20:00Z',
        );
        expect(endBefore(stint, '2026-12-15T08:50:00Z')).toBe(
            '2026-12-15T09:00:01Z',
        );
    });

    it('leaves one alone that had ended by then', () => {
        expect(endBefore(stint, '2026-12-15T09:40:00Z')).toBeNull();
        expect(
            endBefore({ ...stint, ended_at: null }, '2026-12-15T09:20:00Z'),
        ).toBeNull();
    });
});
