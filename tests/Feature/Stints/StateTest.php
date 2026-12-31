<?php

namespace Tests\Feature\Stints;

use App\Models\Stint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class StateTest extends StintTestCase
{
    public function test_an_empty_account(): void
    {
        $this->getJson('/data/state')->assertOk()->assertExactJson([
            'server_now' => '2026-12-15T12:00:00Z', 'timezone' => 'Europe/London',
            'running' => null, 'today' => [], 'earlier' => null, 'tags' => [], 'known' => [],
        ]);
    }

    public function test_the_whole_state(): void
    {
        $this->stint('Emails', '2026-12-14 10:00:00', '2026-12-14 10:20:00', ['admin']);
        $this->stint('emails!', '2026-12-15 08:00:00', '2026-12-15 08:30:00', ['deep', 'admin']);
        $running = $this->stint('Report', '2026-12-15 11:00:00', null);
        $this->stint('Secret', '2026-12-15 11:00:00', null, ['hidden'], $this->someoneElse());

        $this->getJson('/data/state')->assertOk()
            ->assertJsonPath('running.id', $running->id)
            ->assertJsonPath('today.*.title', ['Report', 'emails!'])
            ->assertJsonPath('tags.*.name', ['admin', 'deep'])
            ->assertJsonPath('known', [
                ['key' => 'report', 'title' => 'Report', 'tags' => [], 'goes' => 0, 'typical' => null, 'shortest' => null, 'longest' => null, 'recent' => [], 'last_started_at' => '2026-12-15T11:00:00Z'],
                ['key' => 'emails', 'title' => 'emails!', 'tags' => ['admin', 'deep'], 'goes' => 2, 'typical' => 1500, 'shortest' => 1200, 'longest' => 1800,
                    'recent' => [['date' => '2026-12-14', 'seconds' => 1200], ['date' => '2026-12-15', 'seconds' => 1800]], 'last_started_at' => '2026-12-15T08:00:00Z'],
            ]);
    }

    public function test_a_go_is_one_local_day_and_under_a_minute_does_not_count(): void
    {
        // A break in the middle: one go of 50 minutes.
        $this->stint('Report', '2026-12-10 09:00:00', '2026-12-10 09:30:00');
        $this->stint('Report', '2026-12-10 13:00:00', '2026-12-10 13:20:00');
        // Started by mistake, on its own and twice in one day.
        $this->stint('Report', '2026-12-11 09:00:00', '2026-12-11 09:00:59');
        $this->stint('Report', '2026-12-12 09:00:00', '2026-12-12 09:00:30');
        $this->stint('Report', '2026-12-12 10:00:00', '2026-12-12 10:00:30');

        $this->getJson('/data/state')->assertJsonPath('known.0.recent', [
            ['date' => '2026-12-10', 'seconds' => 3000], ['date' => '2026-12-12', 'seconds' => 60],
        ])->assertJsonPath('known.0.goes', 2)->assertJsonPath('known.0.typical', 1530);
    }

    public function test_days_are_the_users_days_across_clock_changes(): void
    {
        // Summer time began on 29 March 2026: 23:30 UTC is the next day in London.
        $this->stint('Read', '2026-03-28 23:30:00', '2026-03-28 23:40:00');
        $this->stint('Read', '2026-03-29 22:30:00', '2026-03-29 22:40:00');
        $this->stint('Read', '2026-03-29 23:30:00', '2026-03-29 23:40:00');

        $this->getJson('/data/state')->assertJsonPath('known.0.recent.*.date', ['2026-03-28', '2026-03-29', '2026-03-30']);

        $this->user->update(['timezone' => 'America/Los_Angeles']);
        $this->getJson('/data/state')->assertJsonPath('known.0.recent.*.date', ['2026-03-28', '2026-03-29']);
    }

    public function test_today_is_the_local_day_also_when_it_has_25_hours(): void
    {
        $this->travelTo('2026-10-25 23:30:00');
        $this->stint('Before', '2026-10-24 22:59:59', '2026-10-24 23:30:00');
        $this->stint('First', '2026-10-24 23:00:00', '2026-10-24 23:30:00');
        $this->stint('Last', '2026-10-25 23:10:00', '2026-10-25 23:20:00');

        $this->getJson('/data/state')->assertJsonPath('today.*.title', ['Last', 'First']);

        $this->user->update(['timezone' => 'Pacific/Auckland']);
        $this->getJson('/data/state')->assertJsonPath('today.*.title', ['Last']);
    }

    public function test_the_last_finished_one_of_before_today(): void
    {
        $this->stint('Older', '2026-12-14 09:00:00', '2026-12-14 10:00:00');
        $last = $this->stint('Read', '2026-12-14 23:30:00', '2026-12-15 00:05:00', ['book']);
        $this->stint('Walk', '2026-12-15 00:05:00', '2026-12-15 00:20:00');
        $this->stint('Secret', '2026-12-14 23:45:00', '2026-12-14 23:50:00', [], $this->someoneElse());

        $this->getJson('/data/state')
            ->assertJsonPath('earlier.id', $last->id)
            ->assertJsonPath('earlier.ended_at', '2026-12-15T00:05:00Z')
            ->assertJsonPath('earlier.tags', ['book']);

        $last->update(['ended_at' => null]);
        $this->getJson('/data/state')
            ->assertJsonPath('running.id', $last->id)
            ->assertJsonPath('earlier.title', 'Older');
    }

    public function test_a_long_history_stays_fast(): void
    {
        $rows = [];
        $tagIds = [$this->user->tags()->create(['name' => 'a', 'color' => 'teal'])->id, $this->user->tags()->create(['name' => 'b', 'color' => 'plum'])->id];
        $start = now()->subDays(1500);

        for ($i = 0; $i < 20_000; $i++) {
            $title = 'Task '.($i % 250);
            $rows[] = [
                'id' => (string) Str::uuid(), 'user_id' => $this->user->id, 'title' => $title, 'title_key' => Stint::keyFor($title),
                'started_at' => $start->addMinutes($i * 100)->toDateTimeString(), 'ended_at' => $start->addMinutes($i * 100 + 20)->toDateTimeString(),
            ];
        }
        foreach (array_chunk($rows, 2000) as $chunk) {
            DB::table('stints')->insert($chunk);
            DB::table('stint_tag')->insert(array_map(fn (array $row, int $i): array => ['stint_id' => $row['id'], 'tag_id' => $tagIds[$i % 2]], $chunk, array_keys($chunk)));
        }

        DB::enableQueryLog();
        $began = hrtime(true);
        $response = $this->getJson('/data/state')->assertOk()->assertJsonCount(200, 'known');
        $milliseconds = (hrtime(true) - $began) / 1e6;

        $this->assertCount(12, $response->json('known.0.recent'));
        $this->assertLessThanOrEqual(9, count(DB::getQueryLog()));
        // About 50 ms on a laptop; the limit only catches something going very wrong.
        $this->assertLessThan(2000, $milliseconds, "The state took {$milliseconds} ms.");
    }
}
