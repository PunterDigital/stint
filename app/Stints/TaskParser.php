<?php

namespace App\Stints;

/**
 * One spoken or typed line in, a task out. resources/js/stint/parse.ts follows the same rules,
 * and both pass tests/fixtures/parse-cases.json: add a case there before changing one.
 */
final class TaskParser
{
    private const int MAX_MINUTES = 720;

    private const array UNITS = [
        'one' => 1, 'two' => 2, 'three' => 3, 'four' => 4, 'five' => 5, 'six' => 6, 'seven' => 7,
        'eight' => 8, 'nine' => 9, 'ten' => 10, 'eleven' => 11, 'twelve' => 12, 'thirteen' => 13,
        'fourteen' => 14, 'fifteen' => 15, 'sixteen' => 16, 'seventeen' => 17, 'eighteen' => 18,
        'nineteen' => 19,
    ];

    private const array TENS = ['twenty' => 20, 'thirty' => 30, 'forty' => 40, 'fifty' => 50];

    /** @param  iterable<string>  $knownTags */
    public function parse(string $line, iterable $knownTags = []): ParsedTask
    {
        $known = [];

        foreach ($knownTags as $name) {
            $known[$name] = true;
        }

        $written = [];
        $words = [];

        foreach (preg_split('/[\s\p{Z}]+/u', mb_scrub($line), flags: PREG_SPLIT_NO_EMPTY) ?: [] as $word) {
            // "#admin" is a tag; "#1234" and "C#" are text.
            $tag = preg_match('/^#[^\d#]/u', $word) === 1 ? TagName::clean($word) : '';

            if (preg_match('/\p{L}/u', $tag) === 1) {
                $written[] = $tag;
            } else {
                $words[] = $word;
            }
        }

        $rest = $this->tidyEnd(implode(' ', $words), $written !== []);
        $minutes = null;
        $spoken = [];

        while (true) {
            $time = $minutes === null ? $this->cutTime($rest) : null;

            if ($time !== null) {
                $before = $this->tidyEnd($time[0], true);

                // "30 minutes" on its own is the task itself.
                if ($before === '' && $written === [] && $spoken === []) {
                    break;
                }

                [$rest, $minutes] = [$before, $time[1]];

                continue;
            }

            $tag = $this->cutSpokenTag($rest, $known);

            if ($tag === null) {
                break;
            }

            array_unshift($spoken, $tag[1]);
            $rest = $this->tidyEnd($tag[0], true);
        }

        $tags = TagName::list([...$written, ...$spoken]);

        return new ParsedTask($this->capitalise($rest === '' ? ($tags[0] ?? '') : $rest), $tags, $minutes);
    }

    /**
     * The text before a time at the end, and the minutes it says.
     *
     * @return array{string, int}|null
     */
    private function cutTime(string $text): ?array
    {
        if (preg_match($this->timeAtEnd(), $text, $g, PREG_UNMATCHED_AS_NULL) !== 1) {
            return null;
        }

        if (isset($g['halfHour'])) {
            $minutes = 30;
        } elseif (isset($g['minutes'])) {
            $minutes = $this->number($g['minutes']);
        } else {
            $extra = $g['extra'] ?? $g['compact'] ?? $g['hourExtra'] ?? null;
            $minutes = (isset($g['hours']) ? $this->number($g['hours']) : 1) * 60
                + (isset($g['andHalf']) || isset($g['hourAndHalf']) ? 30 : 0)
                + ($extra === null ? 0 : $this->number($extra));
        }

        $minutes = round($minutes);

        return $minutes >= 1 && $minutes <= self::MAX_MINUTES
            ? [substr($text, 0, -strlen((string) $g[0])), (int) $minutes]
            : null;
    }

    private function timeAtEnd(): string
    {
        static $pattern = null;

        if ($pattern === null) {
            // Longest first, or "six" would match the start of "sixteen".
            $units = implode('|', array_reverse(array_keys(self::UNITS)));
            $digits = implode('|', array_slice(array_keys(self::UNITS), 0, 9));
            $tens = implode('|', array_keys(self::TENS));

            $number = '\d+(?:[.,]\d+)?|(?:'.$tens.')(?:[\s-](?:'.$digits.'))?|'.$units;
            $inHours = '(?:hours?|hrs?|h)';
            $inMinutes = '(?:minutes?|mins?|m)';

            $pattern = '/(?:^|\s)(?:'.implode('|', [
                '(?:for\s+)?(?<halfHour>half\s+an?\s+hour|half\s+hour)',
                '(?:for\s+)?(?<hours>'.$number.')\s*'.$inHours.'(?:(?<andHalf>\s+and\s+a\s+half)|\s*(?:and\s+)?(?<extra>'.$number.')\s*'.$inMinutes.'|(?<compact>\d{1,2}))?',
                'for\s+an?\s+hour(?:(?<hourAndHalf>\s+and\s+a\s+half)|\s+(?:and\s+)?(?<hourExtra>'.$number.')\s*'.$inMinutes.')?',
                '(?:for\s+)?(?<minutes>'.$number.')\s*'.$inMinutes,
            ]).')$/iuD';
        }

        return $pattern;
    }

    private function number(string $text): float
    {
        if (ctype_digit($text[0])) {
            return (float) str_replace(',', '.', $text);
        }

        $sum = 0;

        foreach (preg_split('/[\s-]+/', strtolower($text)) ?: [] as $word) {
            $sum += self::TENS[$word] ?? self::UNITS[$word] ?? 0;
        }

        return $sum;
    }

    /**
     * The text before a tag said out loud at the end: "hashtag client work", "tagged admin".
     *
     * @param  array<array-key, true>  $known
     * @return array{string, string}|null
     */
    private function cutSpokenTag(string $text, array $known): ?array
    {
        $words = explode(' ', $text);

        for ($at = count($words) - 2; $at >= 0; $at--) {
            $keyword = mb_strtolower($words[$at]);

            if (! in_array($keyword, ['hashtag', 'tagged', 'tag'], true)) {
                continue;
            }

            $tag = TagName::clean(implode(' ', array_slice($words, $at + 1)));
            // "Check tagged photos" is about photos: only "hashtag" can make a new tag.
            $isNew = $keyword === 'hashtag' && $at === count($words) - 2 && $tag !== '';

            return isset($known[$tag]) || $isNew
                ? [implode(' ', array_slice($words, 0, $at)), $tag]
                : null;
        }

        return null;
    }

    /** Drops a final full stop, and the comma left behind where a tag or time was cut off. */
    private function tidyEnd(string $text, bool $cut): string
    {
        return rtrim($text, $cut ? ' .,' : ' .');
    }

    private function capitalise(string $text): string
    {
        // "iPhone" and "eBay" are written that way on purpose.
        return preg_match('/^.\p{Lu}/u', $text) === 1 ? $text : mb_ucfirst($text);
    }
}
