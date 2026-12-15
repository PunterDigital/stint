<?php

namespace App\Stints;

use App\Models\Stint;
use App\Models\User;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * What the history says about each task. A "go" is all finished stints of a task in one local
 * day; goes under a minute are timers started by mistake and don't count.
 *
 * @phpstan-type KnownTask array{key: string, title: string, tags: list<string>, goes: int, typical: int|null, shortest: int|null, longest: int|null, recent: list<array{date: string, seconds: int}>, last_started_at: string}
 * @phpstan-type Seen array{last_id: string, last_started_at: int, days: array<string, int>}
 */
final class KnownTasks
{
    private const int MAX_TASKS = 200;

    private const int RECENT_GOES = 12;

    private const int SHORTEST_GO = 60;

    /**
     * Most recently used first. Three queries, however long the history is.
     *
     * @return list<KnownTask>
     */
    public function of(User $user): array
    {
        $seen = $this->read($user->stints(), $user->timezone);
        uasort($seen, fn (array $a, array $b): int => $b['last_started_at'] <=> $a['last_started_at']);
        $seen = array_slice($seen, 0, self::MAX_TASKS, true);

        // The last stint of a task says how it's written and tagged now.
        $last = Stint::query()->with('tags')->findMany(array_column($seen, 'last_id'))->keyBy('id');
        $tasks = [];

        foreach ($seen as $key => $task) {
            $stint = $last->get($task['last_id']);

            if ($stint === null) {
                continue;
            }

            $goes = $this->goes($task['days']);
            $seconds = array_values($goes);

            $tasks[] = [
                // PHP turns a key like "2024" into a number.
                'key' => (string) $key,
                'title' => $stint->title,
                'tags' => array_values($stint->tags->map->name->all()),
                'goes' => count($goes),
                'typical' => self::median($seconds),
                'shortest' => $seconds === [] ? null : min($seconds),
                'longest' => $seconds === [] ? null : max($seconds),
                'recent' => array_map(
                    fn (string $date, int $seconds): array => ['date' => $date, 'seconds' => $seconds],
                    array_slice(array_keys($goes), -self::RECENT_GOES),
                    array_slice($seconds, -self::RECENT_GOES),
                ),
                'last_started_at' => gmdate('Y-m-d\TH:i:s\Z', $task['last_started_at']),
            ];
        }

        return $tasks;
    }

    /** What one task usually takes, in seconds. */
    public function typical(User $user, string $title): ?int
    {
        $key = Stint::keyFor($title);
        $seen = $this->read($user->stints()->where('title_key', $key), $user->timezone);

        return self::median(array_values($this->goes($seen[$key]['days'] ?? [])));
    }

    /** @param  list<int>  $seconds */
    public static function median(array $seconds): ?int
    {
        if ($seconds === []) {
            return null;
        }

        sort($seconds);
        $middle = intdiv(count($seconds), 2);

        return count($seconds) % 2 === 1
            ? $seconds[$middle]
            : (int) round(($seconds[$middle - 1] + $seconds[$middle]) / 2);
    }

    /**
     * Adds the stints up in PHP: SQLite and MySQL have no shared way to find a local day.
     *
     * @param  HasMany<Stint, User>  $stints
     * @return array<int|string, Seen>
     */
    private function read(HasMany $stints, string $timezone): array
    {
        $localDays = new LocalDays($timezone);
        $seen = [];

        $rows = $stints->toBase()
            ->select(['id', 'title_key', 'started_at', 'ended_at'])
            ->orderBy('started_at')
            ->orderBy('id')
            ->cursor();

        foreach ($rows as $row) {
            $startedAt = (int) strtotime($row->started_at.' UTC');
            $key = $row->title_key;

            $seen[$key] ??= ['last_id' => '', 'last_started_at' => 0, 'days' => []];
            $seen[$key]['last_id'] = $row->id;
            $seen[$key]['last_started_at'] = $startedAt;

            if ($row->ended_at !== null) {
                $day = $localDays->of($startedAt);
                $seconds = (int) strtotime($row->ended_at.' UTC') - $startedAt;
                $seen[$key]['days'][$day] = ($seen[$key]['days'][$day] ?? 0) + $seconds;
            }
        }

        return $seen;
    }

    /**
     * @param  array<string, int>  $days  oldest first
     * @return array<string, int>
     */
    private function goes(array $days): array
    {
        return array_filter($days, fn (int $seconds): bool => $seconds >= self::SHORTEST_GO);
    }
}
