<?php

namespace App\Stints;

final readonly class ParsedTask
{
    /** @param  list<string>  $tags */
    public function __construct(
        public string $title,
        public array $tags,
        public ?int $plannedMinutes,
    ) {}
}
