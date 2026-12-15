<?php

namespace Tests\Feature\Stints;

use App\Models\Stint;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Tuesday 15 December 2026, noon in London. */
abstract class StintTestCase extends TestCase
{
    use RefreshDatabase;

    protected User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-15 12:00:00');
        $this->user = User::factory()->create(['timezone' => 'Europe/London']);
        $this->actingAs($this->user);
    }

    /** @param  list<string>  $tags */
    protected function stint(string $title, string $start, ?string $end, array $tags = [], ?User $user = null): Stint
    {
        $user ??= $this->user;
        $stint = Stint::factory()->for($user)->create(['title' => $title, 'started_at' => $start, 'ended_at' => $end]);

        foreach ($tags as $name) {
            $stint->tags()->attach($user->tags()->firstOrCreate(['name' => $name], ['color' => 'teal']));
        }

        return $stint;
    }

    /**
     * @param  array<string, mixed>  $with
     * @return array<string, mixed>
     */
    protected function body(array $with = []): array
    {
        return [
            'id' => (string) Str::uuid(),
            'title' => 'Write report',
            'tags' => [],
            'planned_minutes' => null,
            'started_at' => '2026-12-15T12:00:00Z',
            'source' => 'web',
            ...$with,
        ];
    }

    protected function someoneElse(): User
    {
        return User::factory()->create();
    }
}
