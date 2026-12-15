<?php

namespace Tests\Feature;

use App\Models\Stint;
use App\Models\User;
use App\Stints\StatePresenter;
use Database\Seeders\DemoSeeder;
use Database\Seeders\E2ESeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SeedersTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_browser_tests_start_from_six_weeks_that_end_yesterday(): void
    {
        $this->travelTo('2026-12-15 12:00:00');
        $this->seed(E2ESeeder::class);
        $all = fn (): array => Stint::orderBy('id')->get(['id', 'title', 'started_at', 'ended_at'])->toArray();
        $first = $all();

        $user = User::firstWhere('email', 'e2e@example.com');
        $state = app(StatePresenter::class)->state($user);

        $this->assertNull($state['running']);
        $this->assertSame([], $state['today']);
        $this->assertCount(5, $state['tags']);
        $this->assertCount(12, $state['known']);
        $this->assertSame('2026-12-14', substr($state['known'][0]['last_started_at'], 0, 10));
        $this->assertGreaterThan(100, $user->stints()->count());
        $this->assertLessThan('2026-11-06', $user->stints()->min('started_at'));
        $this->assertGreaterThan(0, User::firstWhere('email', 'other@example.com')->stints()->count());
        $this->assertSame(Stint::keyFor('Stand-up'), Stint::firstWhere('title', 'Stand-up')->title_key);

        // The same again: the same stints, not twice as many.
        $this->seed(E2ESeeder::class);
        $this->assertSame($first, $all());
    }

    public function test_the_demo_has_something_today_but_nothing_in_the_future(): void
    {
        $this->travelTo('2026-12-15 15:00:00');
        $this->seed(DemoSeeder::class);

        $this->assertGreaterThan(0, Stint::where('started_at', '>=', '2026-12-15')->count());
        $this->assertSame(0, Stint::where('ended_at', '>', now())->orWhereNull('ended_at')->count());
    }
}
