<?php

namespace Tests\Feature\Stints;

use App\Models\Stint;

class EditTest extends StintTestCase
{
    public function test_a_stint_that_was_never_timed_can_be_added(): void
    {
        $running = $this->stint('Emails', '2026-12-15 11:30:00', null);
        $body = $this->body(['started_at' => '2026-12-15T09:00:00Z', 'ended_at' => '2026-12-15T09:45:00Z', 'tags' => ['admin']]);

        $this->postJson('/data/stints', $body)->assertCreated()->assertExactJson(['stint' => [
            'id' => $body['id'], 'title' => 'Write report', 'tags' => ['admin'],
            'started_at' => '2026-12-15T09:00:00Z', 'ended_at' => '2026-12-15T09:45:00Z',
            'planned_minutes' => null, 'source' => 'web',
        ]]);

        // Sent again: the same answer, no second stint. And what runs carries on.
        $this->postJson('/data/stints', $body)->assertOk()->assertJsonPath('stint.id', $body['id']);
        $this->assertSame(2, Stint::count());
        $this->assertNull($running->refresh()->ended_at);
    }

    public function test_times_have_to_make_sense(): void
    {
        $stint = $this->stint('Emails', '2026-12-15 10:00:00', '2026-12-15 10:30:00');

        foreach ([
            'ended_at' => [
                ['2026-12-15T10:00:00Z', '2026-12-15T09:00:00Z'],
                ['2026-12-15T10:00:00Z', '2026-12-15T10:00:00Z'],
                ['2026-12-14T09:00:00Z', '2026-12-15T09:00:01Z'],
                ['2026-12-15T10:00:00Z', '2026-12-15T13:00:00Z'],
            ],
            'started_at' => [['2026-12-15T13:00:00Z', '2026-12-15T14:00:00Z']],
        ] as $field => $pairs) {
            foreach ($pairs as [$start, $end]) {
                $this->postJson('/data/stints', $this->body(['started_at' => $start, 'ended_at' => $end]))
                    ->assertUnprocessable()->assertJsonValidationErrors($field)->assertJsonStructure(['message', 'errors']);
                $this->patchJson("/data/stints/{$stint->id}", ['started_at' => $start, 'ended_at' => $end])
                    ->assertUnprocessable()->assertJsonValidationErrors($field);
            }
        }

        $this->postJson('/data/stints', $this->body())->assertJsonValidationErrors('ended_at');

        // Exactly 24 hours is fine, and so is a clock that runs half a minute ahead.
        $this->postJson('/data/stints', $this->body(['started_at' => '2026-12-14T09:00:00Z', 'ended_at' => '2026-12-15T09:00:00Z']))->assertCreated();
        $this->postJson('/data/stints', $this->body(['started_at' => '2026-12-15T11:00:00Z', 'ended_at' => '2026-12-15T12:00:30Z']))
            ->assertCreated()->assertJsonPath('stint.ended_at', '2026-12-15T12:00:00Z');
    }

    public function test_carrying_on_takes_back_one_ending_and_no_other(): void
    {
        $stint = $this->stint('Emails', '2026-12-15 10:00:00', '2026-12-15 10:30:00');
        $url = "/data/stints/{$stint->id}";

        // Another device ended it at 10:30; this one wants to take back its own 11:00.
        $this->patchJson($url, ['ended_at' => null, 'reopen_if_ended_at' => '2026-12-15T11:00:00Z', 'title' => 'Reply to Anna'])
            ->assertOk()
            ->assertJsonPath('stint.ended_at', '2026-12-15T10:30:00Z')
            ->assertJsonPath('stint.title', 'Reply to Anna');

        // Not a clash either when something else runs, because nothing is reopened.
        $running = $this->stint('Lunch', '2026-12-15 11:30:00', null);
        $this->patchJson($url, ['ended_at' => null, 'reopen_if_ended_at' => '2026-12-15T11:00:00Z'])->assertOk();
        $this->patchJson($url, ['ended_at' => null, 'reopen_if_ended_at' => '2026-12-15T10:30:00Z'])->assertConflict();
        $running->delete();

        $this->patchJson($url, ['ended_at' => null, 'reopen_if_ended_at' => '2026-12-15T10:30:00Z'])
            ->assertOk()->assertJsonPath('stint.ended_at', null);

        // Sent twice, because the first answer got lost.
        $this->patchJson($url, ['ended_at' => null, 'reopen_if_ended_at' => '2026-12-15T10:30:00Z'])
            ->assertOk()->assertJsonPath('stint.ended_at', null);
    }

    public function test_the_ending_to_take_back_only_counts_when_reopening(): void
    {
        $stint = $this->stint('Emails', '2026-12-15 10:00:00', '2026-12-15 10:30:00');
        $url = "/data/stints/{$stint->id}";

        $this->patchJson($url, ['ended_at' => '2026-12-15T10:45:00Z', 'reopen_if_ended_at' => '2026-12-15T11:00:00Z'])
            ->assertOk()->assertJsonPath('stint.ended_at', '2026-12-15T10:45:00Z');
        $this->patchJson($url, ['reopen_if_ended_at' => '2026-12-15T10:45:00Z'])
            ->assertOk()->assertJsonPath('stint.ended_at', '2026-12-15T10:45:00Z');
        $this->patchJson($url, ['ended_at' => null, 'reopen_if_ended_at' => 'earlier'])
            ->assertUnprocessable()->assertJsonValidationErrors('reopen_if_ended_at');

        // Without it, as before.
        $this->patchJson($url, ['ended_at' => null, 'reopen_if_ended_at' => null])
            ->assertOk()->assertJsonPath('stint.ended_at', null);
    }

    public function test_overlapping_stints_are_allowed(): void
    {
        $this->stint('Emails', '2026-12-15 10:00:00', '2026-12-15 10:30:00');

        $this->postJson('/data/stints', $this->body(['started_at' => '2026-12-15T10:10:00Z', 'ended_at' => '2026-12-15T10:20:00Z']))->assertCreated();
    }

    public function test_only_what_is_sent_changes(): void
    {
        $stint = $this->stint('Emails', '2026-12-15 10:00:00', '2026-12-15 10:30:00', ['admin']);
        $stint->update(['planned_minutes' => 20]);

        $this->patchJson("/data/stints/{$stint->id}", ['title' => 'Reply to Emails!'])->assertOk()
            ->assertJsonPath('stint.title', 'Reply to Emails!')->assertJsonPath('stint.tags', ['admin'])->assertJsonPath('stint.planned_minutes', 20);
        $this->assertSame('reply to emails', $stint->refresh()->title_key);

        $this->patchJson("/data/stints/{$stint->id}", ['tags' => ['Deep'], 'planned_minutes' => null])
            ->assertJsonPath('stint.title', 'Reply to Emails!')->assertJsonPath('stint.tags', ['deep'])->assertJsonPath('stint.planned_minutes', null);
        $this->patchJson("/data/stints/{$stint->id}", ['tags' => []])->assertJsonPath('stint.tags', []);
        $this->patchJson("/data/stints/{$stint->id}", ['title' => ''])->assertJsonValidationErrors('title');
        $this->patchJson("/data/stints/{$stint->id}", ['started_at' => '2026-12-15T09:55:00Z'])
            ->assertJsonPath('stint.started_at', '2026-12-15T09:55:00Z')->assertJsonPath('stint.ended_at', '2026-12-15T10:30:00Z');
    }

    public function test_a_running_stint_can_start_earlier_and_can_be_ended(): void
    {
        $stint = $this->stint('Emails', '2026-12-15 11:50:00', null);

        $this->patchJson("/data/stints/{$stint->id}", ['started_at' => '2026-12-15T11:45:00Z'])
            ->assertOk()->assertJsonPath('stint.started_at', '2026-12-15T11:45:00Z')->assertJsonPath('stint.ended_at', null);
        $this->patchJson("/data/stints/{$stint->id}", ['started_at' => '2026-12-15T12:10:00Z'])->assertJsonValidationErrors('started_at');
        $this->patchJson("/data/stints/{$stint->id}", ['ended_at' => '2026-12-15T11:55:00Z'])->assertJsonPath('stint.ended_at', '2026-12-15T11:55:00Z');
    }

    public function test_only_one_stint_can_be_put_back_to_running(): void
    {
        $done = $this->stint('Emails', '2026-12-15 10:00:00', '2026-12-15 10:30:00');
        $running = $this->stint('Report', '2026-12-15 11:00:00', null);

        $this->patchJson("/data/stints/{$done->id}", ['ended_at' => null])->assertConflict();
        $this->postJson('/data/stints', $this->body(['started_at' => '2026-12-15T10:40:00Z', 'ended_at' => null]))->assertConflict();
        $this->assertNotNull($done->refresh()->ended_at);

        $running->delete();
        $this->patchJson("/data/stints/{$done->id}", ['ended_at' => null])->assertOk()->assertJsonPath('stint.ended_at', null);
    }

    public function test_a_stint_longer_than_a_day_can_still_be_renamed(): void
    {
        $stint = $this->stint('Forgotten', '2026-12-12 10:00:00', '2026-12-14 10:00:00');

        $this->patchJson("/data/stints/{$stint->id}", [
            'title' => 'Renamed', 'started_at' => '2026-12-12T10:00:00Z', 'ended_at' => '2026-12-14T10:00:00Z',
        ])->assertOk()->assertJsonPath('stint.title', 'Renamed');
    }

    public function test_undo_puts_a_deleted_stint_back_as_it_was(): void
    {
        $running = $this->stint('Emails', '2026-12-15 11:00:00', null, ['admin']);
        $long = $this->stint('Forgotten', '2026-12-12 10:00:00', '2026-12-14 10:00:00');
        $instant = $this->stint('Mistake', '2026-12-15 10:00:00', '2026-12-15 10:00:00');
        $all = fn () => $this->getJson('/data/stints')->json('stints');
        $before = $all();

        foreach ([$running, $long, $instant] as $stint) {
            $this->deleteJson("/data/stints/{$stint->id}")->assertNoContent();
            $this->deleteJson("/data/stints/{$stint->id}")->assertNotFound();
        }
        $this->assertSame([], $all());

        foreach ($before as $json) {
            $this->postJson('/data/stints', $json)->assertCreated()->assertExactJson(['stint' => $json]);
        }
        $this->assertSame($before, $all());
    }
}
