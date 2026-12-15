<?php

namespace App\Http\Requests\Stints;

use Illuminate\Foundation\Http\FormRequest;

class TimezoneRequest extends FormRequest
{
    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            // Old names ("Asia/Calcutta") only count where the system's PHP knows them, which
            // Ubuntu's doesn't. The client translates them first (currentZoneName in time.ts).
            'timezone' => ['required', 'string', 'max:64', 'timezone:all_with_bc'],
        ];
    }
}
