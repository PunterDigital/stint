<?php

namespace App\Stints;

use Carbon\CarbonImmutable;

final readonly class NewStint
{
    /**
     * @param  string|null  $id  made by the client; null makes one here
     * @param  list<string>  $tags  cleaned by TagName
     * @param  CarbonImmutable|null  $startedAt  null means now
     */
    public function __construct(
        public string $title,
        public array $tags = [],
        public ?string $id = null,
        public ?CarbonImmutable $startedAt = null,
        public ?CarbonImmutable $endedAt = null,
        public ?int $plannedMinutes = null,
        public string $source = 'web',
    ) {}
}
