import { expect, test } from 'vite-plus/test';
import type { Stint } from '@/stint/types';
import { adviseBox, boxRecord, formatRange, shortDay } from './stats';

const goes = (...minutes: number[]) =>
    minutes.map((minute) => ({ seconds: minute * 60 }));

test('three goes are needed to suggest a box', () => {
    expect(adviseBox(goes(20, 30))).toBeNull();
    expect(adviseBox(goes(20, 30, 40))).toEqual({
        minutes: 40,
        covered: 3,
        of: 3,
    });
});

test('one go that ran on all day does not decide the box', () => {
    expect(adviseBox(goes(20, 22, 25, 28, 30, 31, 33, 41, 35, 480))).toEqual({
        minutes: 35,
        covered: 8,
        of: 10,
    });
});

test('a box is never longer than one can be', () => {
    expect(adviseBox(goes(800, 900, 1000))?.minutes).toBe(720);
});

test('a stint fits its box by the minutes that are shown', () => {
    const stint = (ended_at: string | null, planned: number | null): Stint => ({
        id: 'a',
        title: 'A',
        tags: [],
        started_at: '2026-12-01T10:00:00Z',
        ended_at,
        planned_minutes: planned,
        source: 'web',
    });

    expect(
        boxRecord([
            stint('2026-12-01T10:30:40Z', 30),
            stint('2026-12-01T10:31:00Z', 30),
            stint('2026-12-01T10:31:00Z', null),
            stint(null, 30),
        ]),
    ).toEqual({ boxed: 2, fitted: 1 });
});

test('ranges and short days read naturally', () => {
    expect(formatRange(20 * 60, 55 * 60)).toBe('20–55 min');
    expect(formatRange(45 * 60, 70 * 60)).toBe('45 min – 1 h 10 min');
    expect(formatRange(1210, 1230)).toBe('20 min');
    expect(shortDay('2026-12-14', '2026-12-15')).toBe('Yesterday');
    expect(shortDay('2026-12-08', '2026-12-15')).toBe('Tue 8 Dec');
    expect(shortDay('2025-12-08', '2026-12-15')).toBe('8 Dec 2025');
});
