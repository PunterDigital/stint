<?php

namespace App\Stints;

use App\Enums\TagColor;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

final class Tags
{
    private const int MAX_TAGS = 300;

    /** @return Collection<int, Tag> */
    public function of(User $user): Collection
    {
        return $user->tags()->orderBy('name')->get();
    }

    /**
     * The ids for these names, making the tags that don't exist yet. Call it with the user's
     * row locked (Tracker does), or two devices could make the same tag at once. With MAX_TAGS
     * tags, new ones are left out: the stint matters more than its tag.
     *
     * @param  list<string>  $names  cleaned by TagName
     * @return list<int>
     */
    public function idsFor(User $user, array $names): array
    {
        if ($names === []) {
            return [];
        }

        $tags = $user->tags()->get(['id', 'name', 'color']);
        $ids = [];

        foreach ($names as $name) {
            $tag = $tags->firstWhere('name', $name);

            if ($tag === null && $tags->count() >= self::MAX_TAGS) {
                continue;
            }

            if ($tag === null) {
                $tag = $user->tags()->create(['name' => $name, 'color' => $this->leastUsedColor($tags)]);
                $tags->push($tag);
            }

            $ids[] = $tag->id;
        }

        return $ids;
    }

    public function update(User $user, int $id, ?string $name, ?TagColor $color): void
    {
        UserLock::run($user, function () use ($user, $id, $name, $color): void {
            $tag = $this->find($user, $id);

            if ($name !== null && $name !== $tag->name) {
                $existing = $user->tags()->where('name', $name)->first();

                if ($existing !== null) {
                    $tag = $this->merge($tag, $existing);
                }

                $tag->name = $name;
            }

            if ($color !== null) {
                $tag->color = $color;
            }

            $tag->save();
        });
    }

    public function delete(User $user, int $id): void
    {
        UserLock::run($user, fn () => $this->find($user, $id)->delete());
    }

    private function find(User $user, int $id): Tag
    {
        return $user->tags()->find($id) ?? abort(404, 'That tag is no longer there.');
    }

    /** Everything tagged $from becomes tagged $into, and $from is gone. */
    private function merge(Tag $from, Tag $into): Tag
    {
        DB::table('stint_tag')->insertOrIgnoreUsing(
            ['stint_id', 'tag_id'],
            DB::table('stint_tag')->where('tag_id', $from->id)->select('stint_id')->selectRaw('? as tag_id', [$into->id]),
        );

        $from->delete();

        return $into;
    }

    /** @param  Collection<int, Tag>  $tags */
    private function leastUsedColor(Collection $tags): TagColor
    {
        $uses = $tags->countBy(fn (Tag $tag): string => $tag->color->value);

        // The sort is stable, so ties follow the enum's order.
        return collect(TagColor::cases())->sortBy(fn (TagColor $color): int => $uses->get($color->value, 0))->firstOrFail();
    }
}
