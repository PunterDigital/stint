import { describe, expect, it } from 'vite-plus/test';
import fixture from '../../../tests/fixtures/parse-cases.json';
import { parseTask, tagName } from './parse';

describe('the shared cases', () => {
    it.each(fixture.cases)('$in', ({ in: text, title, tags, minutes }) => {
        const parsed = parseTask(text, fixture.known_tags);

        expect(parsed.title).toBe(title);
        expect([...parsed.tags].sort()).toEqual([...tags].sort());
        expect(parsed.plannedMinutes).toBe(minutes);
    });
});

describe('parseTask', () => {
    const parse = (text: string) => parseTask(text, fixture.known_tags);

    it('takes several spoken tags around the time, in the order they were said', () => {
        expect(
            parse('write report hashtag garden for 1h30m hashtag client work'),
        ).toEqual({
            title: 'Write report',
            tags: ['garden', 'client-work'],
            plannedMinutes: 90,
        });
    });

    it('keeps at most five tags', () => {
        expect(parse('x #a #b #c #d #e #f').tags).toEqual([
            'a',
            'b',
            'c',
            'd',
            'e',
        ]);
    });

    it('accepts the longest box and nothing over it', () => {
        expect(parse('Sleep for 12 hours').plannedMinutes).toBe(720);
        expect(parse('Sleep for 12 hours 1 minute').title).toBe(
            'Sleep for 12 hours 1 minute',
        );
    });

    it.each([
        ['Read for sixteen minutes', 16],
        ['Read for six minutes', 6],
        ['Read for fifty nine minutes', 59],
        ['Read for an hour and ten minutes', 70],
        ['Read for two and', null],
    ])('%s', (text, minutes) => {
        expect(parse(text).plannedMinutes).toBe(minutes);
    });

    it('leaves a lone keyword and a lone # alone', () => {
        expect(parse('Pick a hashtag').title).toBe('Pick a hashtag');
        expect(parse('Press #').title).toBe('Press #');
    });

    it('drops the comma left by a cut', () => {
        expect(parse('Write report, for 10 minutes').title).toBe(
            'Write report',
        );
    });
});

describe('tagName', () => {
    it('stores tags the way the server does', () => {
        expect(tagName('  Client  Work! ')).toBe('client-work');
        expect(tagName('Žlutý_kůň')).toBe('žlutý_kůň');
        expect(tagName('a'.repeat(50))).toHaveLength(40);
    });
});
