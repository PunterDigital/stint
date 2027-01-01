<?php

namespace Tests\Feature\Stints;

use App\Models\Stint;

class LimitsTest extends StintTestCase
{
    public function test_a_long_offline_evening_arrives_in_one_burst(): void
    {
        for ($i = 0; $i < 120; $i++) {
            $this->postJson('/data/stints/start', $this->body())->assertCreated();
        }
    }

    public function test_data_requests_are_limited_per_account_and_the_change_can_be_sent_again(): void
    {
        config(['stint.limits.data_per_minute' => 2]);
        $change = $this->body();

        $this->getJson('/data/state')->assertOk();
        $this->getJson('/data/stints')->assertOk();
        $this->postJson('/data/stints/start', $change)->assertTooManyRequests()->assertJsonStructure(['message'])->assertHeader('Retry-After');
        $this->assertSame(0, Stint::count());

        $this->actingAs($this->someoneElse())->getJson('/data/state')->assertOk();

        $this->travel(61)->seconds();
        $this->actingAs($this->user)->postJson('/data/stints/start', $change)->assertCreated();
    }

    public function test_exports_have_their_own_limit(): void
    {
        for ($i = 0; $i < 10; $i++) {
            $this->get('/history/export')->assertOk();
        }

        $this->get('/history/export')->assertTooManyRequests();
        $this->getJson('/data/state')->assertOk();
    }

    public function test_the_state_has_the_newest_five_hundred_of_today(): void
    {
        $now = now()->toDateTimeString();
        Stint::query()->insert(array_map(fn (int $i): array => [
            'id' => sprintf('00000000-0000-7000-8000-%012d', $i),
            'user_id' => $this->user->id,
            'title' => "Nr $i",
            'title_key' => "nr $i",
            'started_at' => now()->subSeconds(2000 - $i)->toDateTimeString(),
            'ended_at' => $now,
            'source' => 'web',
            'created_at' => $now,
            'updated_at' => $now,
        ], range(1, 501)));

        $this->getJson('/data/state')->assertJsonCount(500, 'today')
            ->assertJsonPath('today.0.title', 'Nr 501')->assertJsonPath('today.499.title', 'Nr 2');
    }
}
