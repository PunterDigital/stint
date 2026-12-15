import { describe, expect, it } from 'vite-plus/test';
import { findKnown, normalizeTitle, suggestTasks } from './match';
import type { KnownTask } from './types';

const task = (
    title: string,
    day: number,
    typical: number | null = 1500,
): KnownTask => ({
    key: normalizeTitle(title),
    title,
    tags: [],
    goes: 1,
    typical,
    shortest: typical,
    longest: typical,
    recent: [],
    last_started_at: `2026-12-${String(day).padStart(2, '0')}T09:00:00Z`,
});

const titles = (tasks: KnownTask[]): string[] => tasks.map((t) => t.title);

describe('normalizeTitle', () => {
    it.each([
        ['Reply to Emails!', 'reply to emails'],
        ['  reply   to  emails ', 'reply to emails'],
        ['Plán — č. 2', 'plán č 2'],
        ['ΟΔΟΣ', 'οδος'],
        [' ?! ', '?!'],
        ['', ''],
    ])('%s', (title, key) => {
        expect(normalizeTitle(title)).toBe(key);
    });
});

describe('suggestTasks', () => {
    const known = [
        task('Write report', 1),
        task('Write invoice', 3),
        task('Weekly write-up', 9),
        task('Report bugs to Anna', 5),
        task('Underwrite loan', 10),
    ];

    it('gives the most recent ones for no text', () => {
        expect(titles(suggestTasks(known, ' ', 2))).toEqual([
            'Underwrite loan',
            'Weekly write-up',
        ]);
    });

    it('puts a title that starts with it first, then a word, then anywhere', () => {
        expect(titles(suggestTasks(known, 'Write'))).toEqual([
            'Write invoice',
            'Write report',
            'Weekly write-up',
            'Underwrite loan',
        ]);
    });

    it('finds the words in any order', () => {
        expect(titles(suggestTasks(known, 'anna rep'))).toEqual([
            'Report bugs to Anna',
        ]);
    });

    it('forgives a typo in a longer word, not in a short one or a number', () => {
        expect(titles(suggestTasks(known, 'wriet rep'))).toEqual([
            'Write report',
        ]);
        expect(titles(suggestTasks(known, 'invioce'))).toEqual([
            'Write invoice',
        ]);
        expect(suggestTasks([task('Call 1234', 1)], 'call 1235')).toEqual([]);
        expect(suggestTasks(known, 'bat')).toEqual([]);
    });

    it('leaves the list it was given as it was', () => {
        const before = [...known];
        suggestTasks(known, '');
        expect(known).toEqual(before);
    });
});

describe('findKnown', () => {
    const known = [
        task('Write report', 1),
        task('Review pull requests', 2),
        task('Walk to the shop', 3),
        task('Fix bug #1234', 4),
        task('Never finished thing', 5, null),
    ];
    const found = (title: string) => findKnown(known, title)?.title ?? null;

    it.each([
        ['write REPORT.', 'Write report'],
        ['Write the report', 'Write report'],
        ['Write report draft', 'Write report'],
        ['Write reports', 'Write report'],
        ['Review pull request', 'Review pull requests'],
        ['Never finished thing', 'Never finished thing'],
    ])('%s is known', (title, known) => {
        expect(found(title)).toBe(known);
    });

    it.each([
        'Report',
        'Write email',
        'Drive to the shop',
        'Fix bug #1235',
        'Never finished things',
        'Reply to the',
        '',
    ])('%s is not', (title) => {
        expect(found(title)).toBeNull();
    });
});
