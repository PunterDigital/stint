<?php

namespace App\Stints;

use Carbon\CarbonImmutable;
use DateTimeZone;

/** Local days of one time zone, also across clock changes. Fast enough to ask 20,000 times. */
final class LocalDays
{
    private readonly DateTimeZone $zone;

    /** The stretch of time, and its UTC offset, that the last answer came from. */
    private int $from = 0;

    private int $until = 0;

    private int $offset = 0;

    public function __construct(private readonly string $timezone)
    {
        $this->zone = new DateTimeZone($timezone);
    }

    /** The local day ("2026-12-15") of a Unix timestamp. */
    public function of(int $timestamp): string
    {
        if ($timestamp < $this->from || $timestamp >= $this->until) {
            $this->from = $timestamp;
            $this->until = $timestamp + 400 * 86400;

            // The first one describes $from itself, the second is the next clock change.
            $changes = $this->zone->getTransitions($this->from, $this->until) ?: [];
            $this->offset = $changes[0]['offset'] ?? 0;
            $this->until = $changes[1]['ts'] ?? $this->until;
        }

        return gmdate('Y-m-d', $timestamp + $this->offset);
    }

    public function today(): string
    {
        return CarbonImmutable::now($this->timezone)->toDateString();
    }

    /** The first moment of a local day, in UTC. */
    public function start(string $day): CarbonImmutable
    {
        return CarbonImmutable::parse($day.' 00:00:00', $this->timezone)->utc();
    }

    /** The first moment after a local day: 23, 24 or 25 hours after its start. */
    public function end(string $day): CarbonImmutable
    {
        return $this->start(CarbonImmutable::parse($day, 'UTC')->addDay()->toDateString());
    }
}
