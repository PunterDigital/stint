<?php

namespace Tests\Feature\Stints;

use App\Models\Stint;

class StartAndStopTest extends StintTestCase
{
    public function test_starting_answers_with_the_stint(): void
    {
        $body = $this->body(['title' => '  Write   report ', 'tags' => ['Deep Work', 'admin'], 'planned_minutes' => 30, 'source' => 'voice', 'started_at' => '2026-12-15T11:58:00.250Z']);

        $this->postJson('/data/stints/start', $body)->assertCreated()->assertExactJson([
            'stint' => [
                'id' => $body['id'],
                'title' => 'Write report',
                'tags' => ['admin', 'deep-work'],
                'started_at' => '2026-12-15T11:58:00Z',
                'ended_at' => null,
                'planned_minutes' => 30,
                'source' => 'voice',
            ],
            'stopped' => null,
        ]);

        $this->assertSame('write report', Stint::sole()->title_key);
    }

    public function test_a_start_in_the_future_is_now_and_zones_are_understood(): void
    {
        $this->postJson('/data/stints/start', $this->body(['started_at' => '2026-12-15T15:00:00Z']))
            ->assertJsonPath('stint.started_at', '2026-12-15T12:00:00Z');
        $this->postJson('/data/stints/start', $this->body(['started_at' => '2026-12-15T12:30:00+01:00']))
            ->assertJsonPath('stint.started_at', '2026-12-15T11:30:00Z');
    }

    public function test_starting_ends_what_runs_at_the_new_start(): void
    {
        $first = $this->stint('Emails', '2026-12-15 11:00:00', null);

        $this->postJson('/data/stints/start', $this->body(['started_at' => '2026-12-15T11:40:00Z']))
            ->assertCreated()
            ->assertJsonPath('stopped.id', $first->id)
            ->assertJsonPath('stopped.ended_at', '2026-12-15T11:40:00Z')
            ->assertJsonPath('stint.ended_at', null);

        $this->assertSame(1, Stint::whereNull('ended_at')->count());
    }

    public function test_the_same_start_twice_changes_nothing(): void
    {
        $body = $this->body(['started_at' => '2026-12-15T11:40:00Z']);
        $this->postJson('/data/stints/start', $body)->assertCreated();
        $this->postJson("/data/stints/{$body['id']}/stop", ['ended_at' => '2026-12-15T11:50:00Z'])->assertOk();
        $running = $this->stint('Emails', '2026-12-15 11:55:00', null);

        $this->postJson('/data/stints/start', [...$body, 'id' => strtoupper($body['id']), 'title' => 'Other'])
            ->assertOk()
            ->assertJsonPath('stint.title', 'Write report')
            ->assertJsonPath('stint.ended_at', '2026-12-15T11:50:00Z')
            ->assertJsonPath('stopped', null);

        $this->assertNull($running->refresh()->ended_at);
        $this->assertSame(2, Stint::count());
    }

    public function test_an_offline_start_arriving_late_ends_where_the_running_one_began(): void
    {
        $running = $this->stint('Emails', '2026-12-15 11:30:00', null);

        $this->postJson('/data/stints/start', $this->body(['started_at' => '2026-12-15T11:00:00Z']))
            ->assertCreated()
            ->assertJsonPath('stint.started_at', '2026-12-15T11:00:00Z')
            ->assertJsonPath('stint.ended_at', '2026-12-15T11:30:00Z')
            ->assertJsonPath('stopped', null);

        $this->assertNull($running->refresh()->ended_at);
    }

    public function test_someone_elses_id_is_not_found_anywhere(): void
    {
        $other = $this->someoneElse();
        $theirs = $this->stint('Secret', '2026-12-15 11:00:00', null, user: $other);

        $this->postJson('/data/stints/start', $this->body(['id' => $theirs->id]))->assertNotFound()->assertDontSee('Secret');
        $this->postJson('/data/stints', $this->body(['id' => $theirs->id, 'started_at' => '2026-12-15T10:00:00Z', 'ended_at' => '2026-12-15T11:00:00Z']))->assertNotFound();
        $this->postJson("/data/stints/{$theirs->id}/stop", ['ended_at' => '2026-12-15T11:50:00Z'])->assertNotFound();
        $this->patchJson("/data/stints/{$theirs->id}", ['title' => 'Mine'])->assertNotFound();
        $this->deleteJson("/data/stints/{$theirs->id}")->assertNotFound();

        $this->assertSame('Secret', $theirs->refresh()->title);
        $this->assertNull($theirs->ended_at);

        // Their running stint doesn't stop mine from starting, or end because of it.
        $this->postJson('/data/stints/start', $this->body())->assertCreated()->assertJsonPath('stopped', null);
        $this->assertNull($theirs->refresh()->ended_at);
    }

    public function test_stopping_is_kept_between_the_start_and_now(): void
    {
        $stop = function (?string $at): string {
            $stint = $this->stint('Emails', '2026-12-15 11:00:00', null);

            return $this->postJson("/data/stints/{$stint->id}/stop", ['ended_at' => $at])->assertOk()->json('stint.ended_at');
        };

        $this->assertSame('2026-12-15T11:20:00Z', $stop('2026-12-15T11:20:00Z'));
        $this->assertSame('2026-12-15T11:00:00Z', $stop('2026-12-15T09:00:00Z'));
        $this->assertSame('2026-12-15T12:00:00Z', $stop('2026-12-15T18:00:00Z'));
        $this->assertSame('2026-12-15T12:00:00Z', $stop(null));
    }

    public function test_stopping_a_stopped_stint_changes_nothing(): void
    {
        $stint = $this->stint('Emails', '2026-12-15 10:00:00', '2026-12-15 10:30:00');

        $this->postJson("/data/stints/{$stint->id}/stop", ['ended_at' => '2026-12-15T11:00:00Z'])
            ->assertOk()->assertJsonPath('stint.ended_at', '2026-12-15T10:30:00Z');
    }

    public function test_bad_starts_are_refused_in_plain_words(): void
    {
        $this->postJson('/data/stints/start', [])->assertUnprocessable()
            ->assertJsonValidationErrors(['id', 'title' => 'Give it a name.']);

        foreach ([
            ['id' => 'nope'], ['title' => str_repeat('a', 201)], ['title' => ' '], ['planned_minutes' => 0], ['planned_minutes' => 721],
            ['started_at' => 'tomorrow'], ['started_at' => '2026-12-15T11:00:00'], ['started_at' => '2026-13-45T11:00:00Z'],
            ['started_at' => '0001-01-01T00:00:00Z'], ['source' => 'other'], ['tags' => 'admin'], ['tags' => [['x']]],
        ] as $wrong) {
            $this->postJson('/data/stints/start', $this->body($wrong))->assertUnprocessable();
        }

        $this->assertSame(0, Stint::count());
    }

    public function test_guests_get_a_401_also_without_asking_for_json(): void
    {
        auth()->logout();

        $this->get('/data/state')->assertUnauthorized();
        $this->post('/data/stints/start', $this->body())->assertUnauthorized();
        $this->get('/')->assertRedirect('/login');
    }

    /**
     * A phone was offline while the laptop was used. Its changes come in afterwards, one by one.
     */
    public function test_a_late_stop_keeps_the_time_it_really_stopped(): void
    {
        $phone = $this->stint('Emails', '2026-12-15 08:00:00', null);
        $laptop = $this->startAt('Report', '11:00');

        $this->assertSame('2026-12-15 11:00:00', (string) $phone->refresh()->ended_at);

        $this->postJson("/data/stints/{$phone->id}/stop", ['ended_at' => '2026-12-15T08:10:00Z'])
            ->assertOk()->assertJsonPath('stint.ended_at', '2026-12-15T08:10:00Z');
        $this->assertNull(Stint::findOrFail($laptop)->ended_at);
    }

    public function test_late_switches_are_filed_in_order(): void
    {
        $this->startAt('Laptop', '11:00');

        foreach (['08:00', '08:10', '08:30'] as $at) {
            $this->startAt("Phone {$at}", $at);
        }

        $this->assertSame(
            ['Phone 08:00 08:10', 'Phone 08:10 08:30', 'Phone 08:30 11:00', 'Laptop '],
            Stint::orderBy('started_at')->get()->map(fn (Stint $s) => $s->title.' '.$s->ended_at?->format('H:i'))->all(),
        );
    }

    public function test_a_late_start_ends_where_a_finished_stint_began(): void
    {
        $this->stint('Laptop', '2026-12-15 09:00:00', '2026-12-15 10:00:00');
        $phone = $this->startAt('Phone', '08:00');

        $this->assertSame('2026-12-15 09:00:00', (string) Stint::findOrFail($phone)->ended_at);
    }

    public function test_a_repeated_start_does_not_bring_back_a_deleted_stint(): void
    {
        $body = $this->body(['started_at' => '2026-12-15T11:00:00Z']);
        $this->postJson('/data/stints/start', $body)->assertCreated();
        $this->deleteJson("/data/stints/{$body['id']}")->assertNoContent();

        $this->postJson('/data/stints/start', $body)->assertNotFound();
        $this->assertSame(0, Stint::count());

        // Undo still does.
        $this->postJson('/data/stints', [...$body, 'ended_at' => null])->assertCreated();
    }

    private function startAt(string $title, string $time): string
    {
        $body = $this->body(['title' => $title, 'started_at' => "2026-12-15T{$time}:00Z"]);
        $this->postJson('/data/stints/start', $body)->assertCreated();

        return $body['id'];
    }
}
