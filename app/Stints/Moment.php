<?php

namespace App\Stints;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Throwable;

/**
 * A moment the way it travels: ISO 8601 with a zone ("2026-12-15T09:12:00Z"), kept in UTC to
 * the second. As a validation rule it refuses everything else ("tomorrow", a time without a zone).
 */
final class Moment implements ValidationRule
{
    private const string PATTERN = '/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/D';

    public static function now(): CarbonImmutable
    {
        return CarbonImmutable::now('UTC')->startOfSecond();
    }

    public static function parse(string $value): CarbonImmutable
    {
        return CarbonImmutable::parse($value)->utc()->startOfSecond();
    }

    public static function iso(CarbonInterface $at): string
    {
        return $at->toImmutable()->utc()->format('Y-m-d\TH:i:s\Z');
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_string($value) || preg_match(self::PATTERN, $value) !== 1) {
            $fail('That time could not be read.');

            return;
        }

        try {
            $year = self::parse($value)->year;
        } catch (Throwable) {
            $year = 0;
        }

        if ($year < 2000 || $year > 2100) {
            $fail('That date could not be read.');
        }
    }
}
