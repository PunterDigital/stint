<?php

namespace App\Http\Requests\Stints;

use App\Stints\Moment;
use Carbon\CarbonImmutable;

class UpdateStintRequest extends StintRequest
{
    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'title' => ['sometimes', 'required', ...$this->titleRules()],
            ...$this->detailRules(),
            'started_at' => ['sometimes', 'required', new Moment],
            'ended_at' => ['sometimes', 'nullable', new Moment],
            'reopen_if_ended_at' => ['sometimes', 'nullable', new Moment],
        ];
    }

    /** @return array{title?: string, tags?: list<string>, started_at?: CarbonImmutable, ended_at?: CarbonImmutable|null, reopen_if_ended_at?: CarbonImmutable, planned_minutes?: int|null} */
    public function changes(): array
    {
        $changes = [];

        if ($this->has('title')) {
            $changes['title'] = $this->string('title')->toString();
        }

        if ($this->has('tags')) {
            $changes['tags'] = $this->tagNames();
        }

        if (($startedAt = $this->moment('started_at')) !== null) {
            $changes['started_at'] = $startedAt;
        }

        if ($this->has('ended_at')) {
            $changes['ended_at'] = $this->moment('ended_at');
        }

        if (($undone = $this->moment('reopen_if_ended_at')) !== null) {
            $changes['reopen_if_ended_at'] = $undone;
        }

        if ($this->has('planned_minutes')) {
            $changes['planned_minutes'] = $this->plannedMinutes();
        }

        return $changes;
    }
}
