<?php

namespace App\Stints;

use App\Enums\TagColor;
use App\Models\Stint;
use App\Models\Tag;
use App\Models\User;

/**
 * The JSON of resources/js/stint/types.ts.
 *
 * @phpstan-import-type KnownTask from KnownTasks
 *
 * @phpstan-type StintJson array{id: string, title: string, tags: list<string>, started_at: string, ended_at: string|null, planned_minutes: int|null, source: string}
 * @phpstan-type TagJson array{id: int, name: string, color: string}
 */
final class StatePresenter
{
    /** More than one a minute for eight hours. */
    private const int MAX_TODAY = 500;

    public function __construct(
        private readonly KnownTasks $knownTasks,
        private readonly Tags $tags,
    ) {}

    /** @return array{server_now: string, timezone: string, running: StintJson|null, today: list<StintJson>, earlier: StintJson|null, tags: list<TagJson>, known: list<KnownTask>} */
    public function state(User $user): array
    {
        $days = new LocalDays($user->timezone);
        $today = $days->today();

        $running = $user->stints()->with('tags')->whereNull('ended_at')->latest('started_at')->first();
        $stints = $user->stints()->with('tags')
            ->where('started_at', '>=', $days->start($today))
            ->where('started_at', '<', $days->end($today))
            ->latest('started_at')->latest('id')
            ->limit(self::MAX_TODAY)
            ->get();
        $earlier = $user->stints()->with('tags')->whereNotNull('ended_at')
            ->where('started_at', '<', $days->start($today))
            ->latest('started_at')->latest('id')
            ->first();

        return [
            'server_now' => Moment::iso(Moment::now()),
            'timezone' => $user->timezone,
            'running' => $running === null ? null : self::stint($running),
            'today' => self::stints($stints),
            'earlier' => $earlier === null ? null : self::stint($earlier),
            'tags' => $this->tags($user),
            'known' => $this->knownTasks->of($user),
        ];
    }

    /** @return StintJson */
    public static function stint(Stint $stint): array
    {
        return [
            'id' => $stint->id,
            'title' => $stint->title,
            'tags' => array_values($stint->tags->map->name->all()),
            'started_at' => Moment::iso($stint->started_at),
            'ended_at' => $stint->ended_at === null ? null : Moment::iso($stint->ended_at),
            'planned_minutes' => $stint->planned_minutes,
            'source' => $stint->source,
        ];
    }

    /**
     * @param  iterable<Stint>  $stints
     * @return list<StintJson>
     */
    public static function stints(iterable $stints): array
    {
        $json = [];

        foreach ($stints as $stint) {
            $json[] = self::stint($stint);
        }

        return $json;
    }

    /** @return list<TagJson> */
    public function tags(User $user): array
    {
        return array_values($this->tags->of($user)->map(fn (Tag $tag): array => [
            'id' => $tag->id,
            'name' => $tag->name,
            'color' => $tag->color->value,
        ])->all());
    }

    /** A stint has the colour of its first tag, or the default one. */
    public static function colorOf(Stint $stint): TagColor
    {
        return $stint->tags->first()->color ?? TagColor::Cobalt;
    }
}
