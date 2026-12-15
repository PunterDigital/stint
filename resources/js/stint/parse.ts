import type { ParsedTask } from './types';

// One spoken or typed line in, a task out. App\Stints\TaskParser follows the same rules, and
// both pass tests/fixtures/parse-cases.json: add a case there before changing one.

export const MAX_TAGS = 5;
const MAX_TAG_LENGTH = 40;
const MAX_MINUTES = 720;

/** A tag the way it's stored: "Client Work" is "client-work"; '' when nothing is left. */
export function tagName(text: string): string {
    const name = text
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^\p{L}\p{N}_-]/gu, '');

    return /[\p{L}\p{N}]/u.test(name)
        ? Array.from(name).slice(0, MAX_TAG_LENGTH).join('')
        : '';
}

const UNITS =
    'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
        ' ',
    );
const TENS = ['twenty', 'thirty', 'forty', 'fifty'];

// Longest first, or "six" would match the start of "sixteen".
const UNIT_WORD = [...UNITS].reverse().join('|');
const NUMBER = `\\d+(?:[.,]\\d+)?|(?:${TENS.join('|')})(?:[\\s-](?:${UNITS.slice(0, 9).join('|')}))?|${UNIT_WORD}`;
const HOURS = '(?:hours?|hrs?|h)';
const MINUTES = '(?:minutes?|mins?|m)';

const TIME_AT_END = new RegExp(
    `(?:^|\\s)(?:${[
        `(?:for\\s+)?(?<halfHour>half\\s+an?\\s+hour|half\\s+hour)`,
        `(?:for\\s+)?(?<hours>${NUMBER})\\s*${HOURS}(?:(?<andHalf>\\s+and\\s+a\\s+half)|\\s*(?:and\\s+)?(?<extra>${NUMBER})\\s*${MINUTES}|(?<compact>\\d{1,2}))?`,
        `for\\s+an?\\s+hour(?:(?<hourAndHalf>\\s+and\\s+a\\s+half)|\\s+(?:and\\s+)?(?<hourExtra>${NUMBER})\\s*${MINUTES})?`,
        `(?:for\\s+)?(?<minutes>${NUMBER})\\s*${MINUTES}`,
    ].join('|')})$`,
    'iu',
);

function toNumber(text: string): number {
    if (/^\d/.test(text)) {
        return Number(text.replace(',', '.'));
    }

    return text
        .toLowerCase()
        .split(/[\s-]+/)
        .reduce((sum, word) => {
            const ten = TENS.indexOf(word);

            return sum + (ten >= 0 ? (ten + 2) * 10 : UNITS.indexOf(word) + 1);
        }, 0);
}

/** The text before a time at the end, and the minutes it says. */
function cutTime(text: string): { rest: string; minutes: number } | null {
    const match = TIME_AT_END.exec(text);

    if (!match) {
        return null;
    }

    const g: Record<string, string | undefined> = match.groups ?? {};
    let minutes: number;

    if (g.halfHour) {
        minutes = 30;
    } else if (g.minutes) {
        minutes = toNumber(g.minutes);
    } else {
        const extra = g.extra ?? g.compact ?? g.hourExtra;
        minutes =
            (g.hours ? toNumber(g.hours) : 1) * 60 +
            (g.andHalf || g.hourAndHalf ? 30 : 0) +
            (extra ? toNumber(extra) : 0);
    }

    minutes = Math.round(minutes);

    return minutes >= 1 && minutes <= MAX_MINUTES
        ? { rest: text.slice(0, match.index), minutes }
        : null;
}

/** The text before a tag said out loud at the end: "hashtag client work", "tagged admin". */
function cutSpokenTag(
    text: string,
    known: ReadonlySet<string>,
): { rest: string; tag: string } | null {
    const words = text.split(' ');

    for (let at = words.length - 2; at >= 0; at--) {
        const keyword = words[at].toLowerCase();

        if (!['hashtag', 'tagged', 'tag'].includes(keyword)) {
            continue;
        }

        const tag = tagName(words.slice(at + 1).join(' '));
        // "Check tagged photos" is about photos: only "hashtag" can make a new tag.
        const isNew =
            keyword === 'hashtag' && at === words.length - 2 && tag !== '';

        return known.has(tag) || isNew
            ? { rest: words.slice(0, at).join(' '), tag }
            : null;
    }

    return null;
}

/** Drops a final full stop, and the comma left behind where a tag or time was cut off. */
const tidyEnd = (text: string, cut: boolean): string =>
    text.replace(cut ? /[\s.,]+$/ : /[\s.]+$/, '');

function capitalise(text: string): string {
    const [first = '', second = ''] = text;

    // "iPhone" and "eBay" are written that way on purpose.
    return /\p{Lu}/u.test(second)
        ? text
        : first.toUpperCase() + text.slice(first.length);
}

export function parseTask(text: string, knownTags: string[]): ParsedTask {
    const known = new Set(knownTags);
    const written: string[] = [];
    const words: string[] = [];

    for (const word of text.split(/\s+/)) {
        const tag = /^#[^\d#]/.test(word) ? tagName(word) : '';

        if (/\p{L}/u.test(tag)) {
            written.push(tag);
        } else if (word !== '') {
            words.push(word);
        }
    }

    let rest = tidyEnd(words.join(' '), written.length > 0);
    let plannedMinutes: number | null = null;
    const spoken: string[] = [];

    for (;;) {
        const time: ReturnType<typeof cutTime> =
            plannedMinutes === null ? cutTime(rest) : null;
        const tag = time ? null : cutSpokenTag(rest, known);

        if (time) {
            // "30 minutes" on its own is the task itself.
            if (
                tidyEnd(time.rest, true) === '' &&
                !written.length &&
                !spoken.length
            ) {
                break;
            }

            plannedMinutes = time.minutes;
            rest = tidyEnd(time.rest, true);
        } else if (tag) {
            spoken.unshift(tag.tag);
            rest = tidyEnd(tag.rest, true);
        } else {
            break;
        }
    }

    const tags = [...new Set([...written, ...spoken])].slice(0, MAX_TAGS);

    return {
        title: capitalise(rest === '' ? (tags[0] ?? '') : rest),
        tags,
        plannedMinutes,
    };
}
