<?php

namespace App\Stints;

use App\Models\Stint;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** The history's date range, tag and search, for the page and for the CSV file. */
final readonly class HistoryFilter
{
    public function __construct(
        public ?string $from = null,
        public ?string $to = null,
        public ?string $tag = null,
        public ?string $search = null,
    ) {}

    /** @return HasMany<Stint, User> */
    public function stints(User $user): HasMany
    {
        $days = new LocalDays($user->timezone);
        $stints = $user->stints()->with('tags');

        if ($this->from !== null) {
            $stints->where('started_at', '>=', $days->start($this->from));
        }

        if ($this->to !== null) {
            $stints->where('started_at', '<', $days->end($this->to));
        }

        if ($this->tag !== null) {
            $stints->whereHas('tags', fn (Builder $tags) => $tags->where('name', $this->tag));
        }

        if ($this->search !== null) {
            // The title as typed, or the same words with other punctuation and capitals.
            $stints->where(fn (Builder $either) => $either
                ->whereRaw("title like ? escape '!'", [$this->like($this->search)])
                ->orWhereRaw("title_key like ? escape '!'", [$this->like(Stint::keyFor($this->search))]));
        }

        return $stints;
    }

    private function like(string $text): string
    {
        return '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $text).'%';
    }
}
