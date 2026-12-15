import type { KnownTask } from './types';

/** The task a title belongs to. Must give the same as App\Models\Stint::keyFor. */
export function normalizeTitle(title: string): string {
    const lower = title.toLowerCase();
    const key = lower.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

    return key === '' ? lower.trim() : key;
}

/** Edits between two words, a swap of neighbours counting as one. With `prefix`, the end of `b` is free. */
function distance(a: string, b: string, prefix = false): number {
    let beforeLast: number[] = [];
    let last = Array.from({ length: b.length + 1 }, (_, j) => j);

    for (let i = 1; i <= a.length; i++) {
        const row = [i];

        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + cost);

            if (
                i > 1 &&
                j > 1 &&
                a[i - 1] === b[j - 2] &&
                a[i - 2] === b[j - 1]
            ) {
                row[j] = Math.min(row[j], beforeLast[j - 2] + 1);
            }
        }

        beforeLast = last;
        last = row;
    }

    return prefix ? Math.min(...last) : last[b.length];
}

/** Short words and numbers get no slack: "call 1" is not "call 2". */
function slack(word: string): number {
    if (word.length < 4 || /\p{N}/u.test(word)) {
        return 0;
    }

    return word.length < 8 ? 1 : 2;
}

/** Lower is better; null is no match. */
function rank(key: string, query: string): number | null {
    if (key.startsWith(query)) {
        return 0;
    }

    if (key.includes(` ${query}`)) {
        return 1;
    }

    const words = key.split(' ');
    const asked = query.split(' ');

    if (asked.every((q) => words.some((w) => w.startsWith(q)))) {
        return 2;
    }

    if (asked.every((q) => key.includes(q))) {
        return 3;
    }

    return asked.every((q) =>
        words.some((w) => w.startsWith(q) || distance(q, w, true) <= slack(q)),
    )
        ? 4
        : null;
}

const byRecency = (a: KnownTask, b: KnownTask): number =>
    Date.parse(b.last_started_at) - Date.parse(a.last_started_at);

/** Known tasks that fit what's typed so far, best first; the most recent ones for no text. */
export function suggestTasks(
    known: readonly KnownTask[],
    text: string,
    limit = 6,
): KnownTask[] {
    const query = normalizeTitle(text);

    if (query === '') {
        return [...known].sort(byRecency).slice(0, limit);
    }

    return known
        .map((task) => ({ task, rank: rank(task.key, query) }))
        .filter((m): m is { task: KnownTask; rank: number } => m.rank !== null)
        .sort((a, b) => a.rank - b.rank || byRecency(a.task, b.task))
        .slice(0, limit)
        .map((m) => m.task);
}

const SMALL_WORDS = new Set(
    'a an and at by for from in my of on or the to up with'.split(' '),
);

/** Words that say what a task is about, without the small ones unless there's nothing else. */
function tellingWords(key: string): string[] {
    const words = [...new Set(key.split(' '))];
    const telling = words.filter((w) => !SMALL_WORDS.has(w));

    return telling.length > 0 ? telling : words;
}

const sameWord = (a: string, b: string): boolean =>
    a === b || distance(a, b) <= Math.min(1, slack(a), slack(b));

/** Shared words as a part of the longer title, 0 to 1. A different number is a different task. */
function likeness(a: string[], b: string[]): number {
    const hasOwnNumber = (from: string[], other: string[]): boolean =>
        from.some((w) => /\p{N}/u.test(w) && !other.includes(w));

    if (hasOwnNumber(a, b) && hasOwnNumber(b, a)) {
        return 0;
    }

    const shared = a.filter((w) => b.some((v) => sameWord(w, v))).length;

    return shared / Math.max(a.length, b.length);
}

/** The known task this title means: the same one, or one that shares most of its words. */
export function findKnown(
    known: readonly KnownTask[],
    title: string,
): KnownTask | null {
    const key = normalizeTitle(title);

    if (key === '') {
        return null;
    }

    const same = known.find((task) => task.key === key);

    if (same) {
        return same;
    }

    const words = tellingWords(key);

    return (
        known
            .filter((task) => task.typical !== null)
            .map((task) => ({
                task,
                score: likeness(words, tellingWords(task.key)),
            }))
            .filter((m) => m.score >= 0.6)
            .sort((a, b) => b.score - a.score || byRecency(a.task, b.task))[0]
            ?.task ?? null
    );
}
