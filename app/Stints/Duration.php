<?php

namespace App\Stints;

/** The same words as formatDuration() in resources/js/stint/time.ts. */
final class Duration
{
    /** "under 1 min", "24 min", "1 h", "1 h 05 min". Whole minutes passed, like a clock. */
    public static function text(int $seconds): string
    {
        return $seconds < 60 ? 'under 1 min' : self::minutes(intdiv($seconds, 60));
    }

    public static function minutes(int $minutes): string
    {
        [$hours, $rest] = [intdiv($minutes, 60), $minutes % 60];

        return match (true) {
            $hours === 0 => "{$rest} min",
            $rest === 0 => "{$hours} h",
            default => sprintf('%d h %02d min', $hours, $rest),
        };
    }
}
