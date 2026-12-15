<?php

namespace App\Stints;

use App\Models\Stint;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\ValidationException;

/** Every change to a stint. The rules are numbered in docs/SPEC.md, "Rules the server owns". */
final class Tracker
{
    private const int MAX_SECONDS = 24 * 60 * 60;

    /** A device's clock may run this many seconds ahead before its "now" counts as the future. */
    private const int CLOCK_SLACK = 60;

    public function __construct(private readonly Tags $tags) {}

    /** Rules 1 and 2. */
    public function start(User $user, NewStint $new): Saved
    {
        return UserLock::run($user, function () use ($user, $new): Saved {
            $stored = $this->stored($user, $new->id);

            if ($stored !== null) {
                return new Saved($stored, created: false);
            }

            // The answer to the first try got lost, and another device deleted it since: sending
            // it again must not bring it back. Undo goes through store().
            abort_if($new->id !== null && Cache::has($this->deletedKey($new->id)), 404, 'That stint is no longer there.');

            $startedAt = Moment::now()->min($new->startedAt ?? Moment::now());
            $running = $this->running($user);

            // An offline start that arrives late: it ends where the next stint began, and ends
            // whatever was going on when it began, as if it had arrived in order.
            $next = $user->stints()->where('started_at', '>', $startedAt)->oldest('started_at')->first();

            if ($next !== null) {
                $user->stints()->where('started_at', '<=', $startedAt)->where('ended_at', $next->started_at)
                    ->get()->each->update(['ended_at' => $startedAt]);

                return new Saved($this->create($user, $new, $startedAt, $next->started_at));
            }

            $running?->update(['ended_at' => $startedAt]);

            return new Saved($this->create($user, $new, $startedAt, null), stopped: $running);
        });
    }

    /** Rule 3. */
    public function stop(User $user, string $id, ?CarbonImmutable $endedAt = null): Stint
    {
        return UserLock::run($user, fn (): Stint => $this->end($this->find($user, $id), $endedAt));
    }

    public function stopRunning(User $user): ?Stint
    {
        return UserLock::run($user, function () use ($user): ?Stint {
            $running = $this->running($user);

            return $running === null ? null : $this->end($running, null);
        });
    }

    /** Stops what runs; otherwise starts the last task again. Null when there's no last task. */
    public function toggle(User $user, string $source): ?Saved
    {
        return UserLock::run($user, function () use ($user, $source): ?Saved {
            $stopped = $this->stopRunning($user);

            if ($stopped !== null) {
                return new Saved($stopped, created: false, stopped: $stopped);
            }

            $last = $user->stints()->with('tags')->latest('started_at')->latest('id')->first();

            return $last === null ? null : $this->start($user, new NewStint(
                title: $last->title,
                tags: array_values($last->tags->map->name->all()),
                source: $source,
            ));
        });
    }

    /** Adds a stint that was never timed, or puts a deleted one back (Undo). Rule 6. */
    public function store(User $user, NewStint $new): Saved
    {
        return UserLock::run($user, function () use ($user, $new): Saved {
            $stored = $this->stored($user, $new->id);

            if ($stored !== null) {
                return new Saved($stored, created: false);
            }

            if ($new->endedAt === null) {
                $this->refuseSecondRunning($user);
            }

            $startedAt = $new->startedAt ?? Moment::now();
            $endedAt = $new->endedAt;

            // Undo has to give back exactly what was there, also a stint that a forgotten timer
            // made longer than anyone may type in.
            if (! $this->wasJustDeleted($new->id, $startedAt, $endedAt)) {
                [$startedAt, $endedAt] = $this->checkedTimes($startedAt, $endedAt);
            }

            return new Saved($this->create($user, $new, $startedAt, $endedAt));
        });
    }

    /**
     * Rule 6, and reopening by rule 3. Only the keys in $changes are touched.
     *
     * @param  array{title?: string, tags?: list<string>, started_at?: CarbonImmutable, ended_at?: CarbonImmutable|null, reopen_if_ended_at?: CarbonImmutable, planned_minutes?: int|null}  $changes
     */
    public function update(User $user, string $id, array $changes): Stint
    {
        return UserLock::run($user, function () use ($user, $id, $changes): Stint {
            $stint = $this->find($user, $id);

            // "Carry on" takes back one ending. When another device ended it at another time
            // since, that one stands.
            if (isset($changes['reopen_if_ended_at']) && ($changes['ended_at'] ?? null) === null
                && $stint->ended_at?->getTimestamp() !== $changes['reopen_if_ended_at']->getTimestamp()) {
                unset($changes['ended_at']);
            }

            $startedAt = $changes['started_at'] ?? $stint->started_at;
            $endedAt = array_key_exists('ended_at', $changes) ? $changes['ended_at'] : $stint->ended_at;

            // Times that didn't change aren't checked, so a 30-hour stint can still be renamed.
            if ($startedAt->notEqualTo($stint->started_at) || $endedAt?->getTimestamp() !== $stint->ended_at?->getTimestamp()) {
                if ($endedAt === null && $stint->ended_at !== null) {
                    $this->refuseSecondRunning($user);
                }

                [$stint->started_at, $stint->ended_at] = $this->checkedTimes($startedAt, $endedAt);
            }

            $stint->title = $changes['title'] ?? $stint->title;

            if (array_key_exists('planned_minutes', $changes)) {
                $stint->planned_minutes = $changes['planned_minutes'];
            }

            $stint->save();

            if (isset($changes['tags'])) {
                $stint->tags()->sync($this->tags->idsFor($user, $changes['tags']));
            }

            return $stint->load('tags');
        });
    }

    public function delete(User $user, string $id): void
    {
        UserLock::run($user, function () use ($user, $id): void {
            $stint = $this->find($user, $id);
            Cache::put($this->deletedKey($id), $this->timesOf($stint->started_at, $stint->ended_at), now()->addDay());
            $stint->delete();
        });
    }

    private function running(User $user): ?Stint
    {
        return $user->stints()->with('tags')->whereNull('ended_at')->latest('started_at')->first();
    }

    private function find(User $user, string $id): Stint
    {
        return $user->stints()->with('tags')->find($id) ?? abort(404, 'That stint is no longer there.');
    }

    /** The stint this id already belongs to. Someone else's is a 404, like everywhere else. */
    private function stored(User $user, ?string $id): ?Stint
    {
        $taken = $id !== null && Stint::query()->whereKey($id)->exists();

        return $taken ? $this->find($user, $id) : null;
    }

    private function create(User $user, NewStint $new, CarbonImmutable $startedAt, ?CarbonImmutable $endedAt): Stint
    {
        $stint = $user->stints()->create([
            ...($new->id === null ? [] : ['id' => $new->id]),
            'title' => $new->title,
            'started_at' => $startedAt,
            'ended_at' => $endedAt,
            'planned_minutes' => $new->plannedMinutes,
            'source' => $new->source,
        ]);

        $stint->tags()->attach($this->tags->idsFor($user, $new->tags));

        return $stint->load('tags');
    }

    private function end(Stint $stint, ?CarbonImmutable $endedAt): Stint
    {
        // An offline stop can arrive after another device's start already ended this one, later.
        if ($stint->ended_at === null || ($endedAt !== null && $endedAt->isBefore($stint->ended_at))) {
            $endedAt = ($endedAt ?? Moment::now())->min(Moment::now())->max($stint->started_at);
            $stint->update(['ended_at' => $endedAt]);
        }

        return $stint;
    }

    private function refuseSecondRunning(User $user): void
    {
        abort_if($this->running($user) !== null, 409, 'Something else is running. Stop it first.');
    }

    /** @return array{CarbonImmutable, CarbonImmutable|null} */
    private function checkedTimes(CarbonImmutable $startedAt, ?CarbonImmutable $endedAt): array
    {
        $startedAt = $this->notFuture('started_at', $startedAt);

        if ($endedAt === null) {
            return [$startedAt, null];
        }

        $endedAt = $this->notFuture('ended_at', $endedAt);
        $seconds = $endedAt->getTimestamp() - $startedAt->getTimestamp();

        if ($seconds <= 0) {
            throw ValidationException::withMessages(['ended_at' => 'The end has to be after the start.']);
        }

        if ($seconds > self::MAX_SECONDS) {
            throw ValidationException::withMessages(['ended_at' => 'That is more than 24 hours. Check the dates.']);
        }

        return [$startedAt, $endedAt];
    }

    private function notFuture(string $field, CarbonImmutable $at): CarbonImmutable
    {
        $now = Moment::now();

        if ($at->isAfter($now->addSeconds(self::CLOCK_SLACK))) {
            throw ValidationException::withMessages([$field => 'That time is still to come.']);
        }

        return $at->min($now);
    }

    private function wasJustDeleted(?string $id, CarbonImmutable $startedAt, ?CarbonImmutable $endedAt): bool
    {
        return $id !== null && Cache::get($this->deletedKey($id)) === $this->timesOf($startedAt, $endedAt);
    }

    private function deletedKey(string $id): string
    {
        return 'stint-deleted:'.$id;
    }

    private function timesOf(CarbonImmutable $startedAt, ?CarbonImmutable $endedAt): string
    {
        return $startedAt->getTimestamp().'-'.$endedAt?->getTimestamp();
    }
}
