<?php

namespace App\Http\Requests\Stints;

use App\Stints\Moment;
use Carbon\CarbonImmutable;

class StopStintRequest extends StintRequest
{
    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return ['ended_at' => ['nullable', new Moment]];
    }

    public function endedAt(): ?CarbonImmutable
    {
        return $this->moment('ended_at');
    }
}
