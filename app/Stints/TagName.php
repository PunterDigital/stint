<?php

namespace App\Stints;

/** How tags are written: lower case, "-" for spaces, letters, digits, "-" and "_" only. */
final class TagName
{
    public const int MAX_LENGTH = 40;

    public const int MAX_PER_STINT = 5;

    /** "Client Work" is "client-work"; '' when nothing usable is left. */
    public static function clean(string $text): string
    {
        $name = preg_replace('/[\s\p{Z}]+/u', '-', trim(mb_strtolower(mb_scrub($text)))) ?? '';
        $name = preg_replace('/[^\p{L}\p{N}_-]/u', '', $name) ?? '';

        return preg_match('/[\p{L}\p{N}]/u', $name) === 1 ? mb_substr($name, 0, self::MAX_LENGTH) : '';
    }

    /**
     * @param  iterable<mixed>  $texts
     * @return list<string> cleaned, no repeats, the first five
     */
    public static function list(iterable $texts): array
    {
        $names = [];

        foreach ($texts as $text) {
            $name = is_string($text) ? self::clean($text) : '';

            if ($name !== '' && ! in_array($name, $names, true)) {
                $names[] = $name;
            }
        }

        return array_slice($names, 0, self::MAX_PER_STINT);
    }
}
