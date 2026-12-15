<?php

namespace App\Http\Requests\Stints;

use App\Stints\Moment;
use App\Stints\NewStint;

class StoreStintRequest extends StintRequest
{
    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            ...$this->newStintRules(),
            'started_at' => ['required', new Moment],
            // Null puts a running stint back (Undo), so leaving it out by accident is refused.
            'ended_at' => ['present', 'nullable', new Moment],
        ];
    }

    public function stint(): NewStint
    {
        return $this->newStint();
    }
}
