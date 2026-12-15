import { describe, expect, it } from 'vite-plus/test';
import type { Stint } from '@/stint/types';
import { layoutDay } from './dayLine';

const stint = (started_at: string, ended_at: string | null): Stint => ({
    id: started_at,
    title: 'Write report',
    tags: [],
    started_at,
    ended_at,
    planned_minutes: null,
    source: 'web',
});

const day = '2026-12-15';
const at = (time: string) => `${day}T${time}:00Z`;
const layout = (stints: Stint[], now = '2026-12-20T12:00:00Z', tz = 'UTC') =>
    layoutDay(stints, day, tz, Date.parse(now));

describe('layoutDay', () => {
    it('shows 08:00 to 18:00 for a quiet day', () => {
        expect(layout([]).labels.map(({ text }) => text)).toEqual([
            '08:00',
            '10:00',
            '12:00',
            '14:00',
            '16:00',
            '18:00',
        ]);
    });

    it('puts a block at its true time', () => {
        const [block] = layout([stint(at('09:00'), at('10:00'))]).blocks;

        expect(block.left).toBeCloseTo(10);
        expect(block.width).toBeCloseTo(10);
    });

    it('widens for early and late work', () => {
        const { labels } = layout([
            stint(at('06:05'), at('06:30')),
            stint(at('21:00'), at('21:50')),
        ]);

        expect(labels[0].text).toBe('05:00');
        expect(labels.length).toBeLessThanOrEqual(7);
        expect(labels.at(-1)?.left).toBeLessThanOrEqual(100);
    });

    it('cuts a stint at midnight', () => {
        const { blocks } = layout([stint(at('23:30'), '2026-12-16T01:00:00Z')]);

        expect(blocks[0].left + blocks[0].width).toBeCloseTo(100);
    });

    it('draws a running stint up to now, and marks now', () => {
        const { blocks, now } = layout([stint(at('09:00'), null)], at('13:00'));

        expect(blocks[0].running).toBe(true);
        expect(blocks[0].left + blocks[0].width).toBeCloseTo(50);
        expect(now).toBeCloseTo(50);
    });

    it('marks no now on another day', () => {
        expect(layout([]).now).toBeNull();
    });

    it('uses the hours of the time zone', () => {
        const { blocks } = layout(
            [stint(at('08:00'), at('09:00'))],
            undefined,
            'Europe/Prague',
        );

        expect(blocks[0].left).toBeCloseTo(10);
    });
});
