<?php

namespace Tests\Feature\Stints;

use App\Models\Tag;

class TagsTest extends StintTestCase
{
    public function test_tags_are_made_once_tidied_and_at_most_five(): void
    {
        $this->postJson('/data/stints/start', $this->body(['tags' => ['Client  Work!', 'client-work', '', null, 'Überblick', 'a_1', 'b', 'c', 'd']]))
            ->assertCreated()->assertJsonPath('stint.tags', ['a_1', 'b', 'c', 'client-work', 'überblick']);
        $this->postJson('/data/stints/start', $this->body(['tags' => ['client work']]))->assertCreated();

        $this->assertSame(5, Tag::count());
    }

    public function test_a_new_tag_gets_the_least_used_colour_in_order(): void
    {
        $color = fn (string $name): string => collect($this->postJson('/data/stints/start', $this->body(['tags' => [$name]]))->assertCreated()->json() ? $this->getJson('/data/state')->json('tags') : [])
            ->firstWhere('name', $name)['color'];

        Tag::factory()->for($this->user)->create(['color' => 'teal']);
        // Someone else's colours don't count.
        Tag::factory()->for($this->someoneElse())->create(['color' => 'cobalt']);

        $this->assertSame(
            ['cobalt', 'coral', 'plum', 'moss', 'rose', 'ochre', 'slate', 'cobalt', 'teal'],
            array_map($color, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']),
        );
    }

    public function test_with_three_hundred_tags_a_stint_is_saved_without_its_new_one(): void
    {
        Tag::factory()->for($this->someoneElse())->create();
        $rows = array_map(fn (int $i): array => ['user_id' => $this->user->id, 'name' => "t$i", 'color' => 'teal'], range(1, 299));
        Tag::query()->insert($rows);

        $this->postJson('/data/stints/start', $this->body(['tags' => ['last']]))->assertCreated()->assertJsonPath('stint.tags', ['last'])->assertJsonMissingPath('tags_left_out');
        $full = $this->body(['tags' => ['one-more', 't7']]);
        $this->postJson('/data/stints/start', $full)->assertCreated()->assertJsonPath('stint.tags', ['t7'])->assertJsonPath('tags_left_out', ['one-more']);
        // The same start again, sent after a lost answer: it isn't said twice.
        $this->postJson('/data/stints/start', $full)->assertOk()->assertJsonMissingPath('tags_left_out');

        $this->patchJson("/data/stints/{$full['id']}", ['tags' => ['t8', 'another']])->assertOk()
            ->assertJsonPath('stint.tags', ['t8'])->assertJsonPath('tags_left_out', ['another']);
        $this->patchJson("/data/stints/{$full['id']}", ['title' => 'Same tags'])->assertOk()->assertJsonMissingPath('tags_left_out');
        $this->postJson('/data/stints', $this->body(['tags' => ['third'], 'started_at' => '2026-12-14T10:00:00Z', 'ended_at' => '2026-12-14T10:30:00Z']))
            ->assertCreated()->assertJsonPath('tags_left_out', ['third']);

        $this->assertSame(300, $this->user->tags()->count());
    }

    public function test_renaming_and_recolouring(): void
    {
        $stint = $this->stint('Emails', '2026-12-15 10:00:00', '2026-12-15 10:30:00', ['admin']);
        $tag = Tag::sole();

        $this->patchJson("/data/tags/{$tag->id}", ['name' => 'Office Work', 'color' => 'plum'])->assertOk()
            ->assertExactJson(['tags' => [['id' => $tag->id, 'name' => 'office-work', 'color' => 'plum']]]);
        $this->patchJson("/data/tags/{$tag->id}", ['name' => 'office-work'])->assertOk();
        $this->assertSame(['office-work'], $stint->tags()->pluck('name')->all());

        $this->patchJson("/data/tags/{$tag->id}", ['name' => '!!'])->assertJsonValidationErrors('name');
        $this->patchJson("/data/tags/{$tag->id}", ['color' => 'red'])->assertJsonValidationErrors('color');
    }

    public function test_renaming_to_a_name_that_exists_merges_the_two(): void
    {
        $both = $this->stint('Both', '2026-12-15 08:00:00', '2026-12-15 08:30:00', ['admin', 'office']);
        $one = $this->stint('One', '2026-12-15 09:00:00', '2026-12-15 09:30:00', ['admin']);
        $admin = Tag::firstWhere('name', 'admin');
        $office = Tag::firstWhere('name', 'office');
        $office->update(['color' => 'rose']);

        $this->patchJson("/data/tags/{$admin->id}", ['name' => 'Office'])->assertOk()
            ->assertExactJson(['tags' => [['id' => $office->id, 'name' => 'office', 'color' => 'rose']]]);

        $this->assertSame(['office'], $both->tags()->pluck('name')->all());
        $this->assertSame(['office'], $one->tags()->pluck('name')->all());
        $this->assertDatabaseCount('stint_tag', 2);
    }

    public function test_removing_a_tag_keeps_its_stints(): void
    {
        $stint = $this->stint('Emails', '2026-12-15 10:00:00', '2026-12-15 10:30:00', ['admin', 'deep']);
        $admin = Tag::firstWhere('name', 'admin');

        $this->deleteJson("/data/tags/{$admin->id}")->assertOk()->assertJsonCount(1, 'tags')->assertJsonPath('tags.0.name', 'deep');
        $this->assertSame(['deep'], $stint->tags()->pluck('name')->all());
    }

    public function test_someone_elses_tag_is_not_found(): void
    {
        $theirs = Tag::factory()->for($this->someoneElse())->create();

        $this->patchJson("/data/tags/{$theirs->id}", ['color' => 'plum'])->assertNotFound();
        $this->deleteJson("/data/tags/{$theirs->id}")->assertNotFound();
        $this->deleteJson('/data/tags/abc')->assertNotFound();
        $this->assertModelExists($theirs);
    }
}
