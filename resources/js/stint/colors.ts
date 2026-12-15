import type { TagColor } from './types';

/** The order new tags get their colour in. Same keys as App\Enums\TagColor. */
export const TAG_COLORS: readonly TagColor[] = [
    'cobalt',
    'teal',
    'coral',
    'plum',
    'moss',
    'rose',
    'ochre',
    'slate',
];

/** A stint with no tag. */
export const DEFAULT_COLOR: TagColor = 'cobalt';

/** Put on an element to make `bg-tone` / `text-tone-text` inside it use this colour. */
export function toneStyle(color: TagColor): Record<string, string> {
    return {
        '--tone': `var(--c-${color})`,
        '--tone-text': `var(--c-${color}-text)`,
    };
}
