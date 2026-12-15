<?php

namespace Tests\Feature\Stints;

use App\Models\Stint;

class HistoryTest extends StintTestCase
{
    /**
     * @param  array<string, string>  $query
     * @return list<string>
     */
    private function titles(array $query): array
    {
        return $this->getJson('/data/stints?'.http_build_query($query))->assertOk()->json('stints.*.title');
    }

    public function test_it_comes_in_pages_of_a_hundred_without_gaps_or_repeats(): void
    {
        // Groups of four start at the same second, so pages also break inside one.
        for ($i = 0; $i < 250; $i++) {
            $at = now()->subDays(3)->addMinutes(intdiv($i, 4));
            Stint::factory()->for($this->user)->create(['title' => "T$i", 'started_at' => $at, 'ended_at' => $at->addMinute()]);
        }
        $this->stint('Secret', '2026-12-13 10:00:00', '2026-12-13 10:20:00', user: $this->someoneElse());

        $seen = [];
        $sizes = [];
        $cursor = null;

        do {
            $page = $this->getJson('/data/stints'.($cursor === null ? '' : '?cursor='.urlencode($cursor)))->assertOk()->json();
            $sizes[] = count($page['stints']);
            $seen = [...$seen, ...$page['stints']];
            $cursor = $page['next_cursor'];
        } while ($cursor !== null);

        $this->assertSame([100, 100, 50], $sizes);
        $this->assertCount(250, array_unique(array_column($seen, 'id')));
        $starts = array_column($seen, 'started_at');
        $sorted = $starts;
        rsort($sorted);
        $this->assertSame($sorted, $starts);
    }

    public function test_a_full_last_page_has_no_next(): void
    {
        Stint::factory()->count(100)->for($this->user)->create();

        $this->getJson('/data/stints')->assertJsonCount(100, 'stints')->assertJsonPath('next_cursor', null);
    }

    public function test_the_range_is_in_local_days_with_both_ends_included(): void
    {
        $this->user->update(['timezone' => 'America/New_York']);
        $this->stint('Monday late', '2026-12-08 04:30:00', '2026-12-08 04:40:00'); // 23:30 on the 7th
        $this->stint('Tuesday', '2026-12-08 05:00:00', '2026-12-08 05:10:00'); // 00:00 on the 8th
        $this->stint('Tuesday late', '2026-12-09 04:59:59', '2026-12-09 05:10:00');
        $this->stint('Wednesday', '2026-12-09 05:00:00', '2026-12-09 05:10:00');

        $this->assertSame(['Tuesday late', 'Tuesday'], $this->titles(['from' => '2026-12-08', 'to' => '2026-12-08']));
        $this->assertSame(['Wednesday', 'Tuesday late', 'Tuesday'], $this->titles(['from' => '2026-12-08']));
        $this->assertSame(['Monday late'], $this->titles(['to' => '2026-12-07']));
        $this->assertSame([], $this->titles(['from' => '2026-12-09', 'to' => '2026-12-08']));
    }

    public function test_by_tag_and_by_text(): void
    {
        $this->stint('Follow-up: Anna', '2026-12-10 09:00:00', '2026-12-10 09:10:00', ['calls']);
        $this->stint('Save 50% now_ok', '2026-12-11 09:00:00', '2026-12-11 09:10:00', ['calls', 'admin']);
        $this->stint('Écrire', '2026-12-12 09:00:00', '2026-12-12 09:10:00');

        $this->assertSame(['Save 50% now_ok', 'Follow-up: Anna'], $this->titles(['tag' => 'calls']));
        $this->assertSame([], $this->titles(['tag' => 'nothing']));
        $this->assertSame(['Follow-up: Anna'], $this->titles(['q' => 'follow up anna']));
        $this->assertSame(['Save 50% now_ok'], $this->titles(['q' => '50%']));
        $this->assertSame(['Save 50% now_ok'], $this->titles(['q' => '%']));
        $this->assertSame(['Save 50% now_ok'], $this->titles(['q' => 'now_o']));
        $this->assertSame(['Écrire'], $this->titles(['q' => 'éCR']));
        $this->assertSame(['Save 50% now_ok'], $this->titles(['q' => 'save', 'tag' => 'admin', 'from' => '2026-12-11']));
    }

    public function test_odd_questions_are_refused(): void
    {
        foreach (['from=yesterday', 'to=2026-02-30', 'cursor=abc', 'q[]=x'] as $query) {
            $this->getJson('/data/stints?'.$query)->assertUnprocessable();
        }
    }

    public function test_days_no_calendar_needs_are_refused(): void
    {
        $this->getJson('/data/stints?to=9999-12-31')->assertUnprocessable();
        $this->getJson('/data/stints?from=0001-01-01')->assertUnprocessable();
    }
}
