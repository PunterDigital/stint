<?php

namespace App\Http\Requests\Stints;

use App\Stints\Moment;
use App\Stints\NewStint;

class StartStintRequest extends StintRequest
{
    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [...$this->newStintRules(), 'started_at' => ['nullable', new Moment]];
    }

    public function stint(): NewStint
    {
        return $this->newStint();
    }
}
