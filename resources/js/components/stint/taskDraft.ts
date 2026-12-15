import { normalizeTitle } from '@/stint/match';
import { MAX_TAGS, parseTask } from '@/stint/parse';
import type { KnownTask, ParsedTask } from '@/stint/types';

/** What's in the input, and what was chosen with taps on top of the text. */
export type Draft = {
    text: string;
    tags: string[];
    minutes: number | null;
    /** A chip or box was changed by hand: stop filling in the task's usual tags. */
    touched: boolean;
};

export const emptyDraft = (text = ''): Draft => ({
    text,
    tags: [],
    minutes: null,
    touched: false,
});

/** The task with exactly this title, so its tags (and colour) come along without typing them. */
export function sameTask(
    known: readonly KnownTask[],
    title: string,
): KnownTask | null {
    const key = normalizeTitle(title);

    return known.find((task) => task.key === key) ?? null;
}

/** What Enter would start. */
export function readDraft(
    draft: Draft,
    known: readonly KnownTask[],
    tagNames: string[],
): ParsedTask {
    const parsed = parseTask(draft.text, tagNames);
    const tags = [...new Set([...draft.tags, ...parsed.tags])];

    return {
        title: parsed.title,
        tags:
            tags.length === 0 && !draft.touched
                ? (sameTask(known, parsed.title)?.tags ?? [])
                : tags.slice(0, MAX_TAGS),
        plannedMinutes: draft.minutes ?? parsed.plannedMinutes,
    };
}

/**
 * A chip was removed or a box picked. The tags and time move out of the text into the
 * draft, so what's typed and what's shown can't disagree.
 */
export function changeDraft(
    task: ParsedTask,
    change: Partial<Pick<ParsedTask, 'tags' | 'plannedMinutes'>>,
): Draft {
    const next = { ...task, ...change };

    return {
        text: next.title,
        tags: next.tags,
        minutes: next.plannedMinutes,
        touched: true,
    };
}
