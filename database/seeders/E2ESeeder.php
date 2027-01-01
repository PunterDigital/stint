<?php

namespace Database\Seeders;

use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;

/** For the browser tests: history up to yesterday, nothing today, nothing running. */
class E2ESeeder extends Seeder
{
    use SeedsHistory;

    public function run(): void
    {
        $endOfYesterday = CarbonImmutable::now('Europe/London')->startOfDay()->subSecond();

        $this->history($this->person('Robin Example', 'e2e@example.com', 'Europe/London'), 42, $endOfYesterday, 6361);
        $this->history($this->person('Other Person', 'other@example.com', 'America/New_York'), 4, $endOfYesterday, 7);
        // Deletes the account (auth.spec.ts).
        $this->history($this->person('Leaving Person', 'leaving@example.com', 'Europe/London'), 2, $endOfYesterday, 11);
        // Has no room for another tag (full-tags.spec.ts).
        $this->person('Full Person', 'full@example.com', 'Europe/London')->tags()->createMany(
            array_map(fn (int $i): array => ['name' => "t$i", 'color' => 'teal'], range(1, 300)),
        );
    }
}
