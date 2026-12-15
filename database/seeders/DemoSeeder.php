<?php

namespace Database\Seeders;

use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;

/** For screenshots: the same six weeks, and today up to now. Log in as demo@example.com / password. */
class DemoSeeder extends Seeder
{
    use SeedsHistory;

    public function run(): void
    {
        $this->history($this->person('Robin Example', 'demo@example.com', 'Europe/London'), 42, CarbonImmutable::now('UTC'), 6361);
    }
}
