<?php

namespace App\Http\Requests\Stints;

use Illuminate\Foundation\Http\FormRequest;

class TimezoneRequest extends FormRequest
{
    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            // With the old names too: Chrome still says "Asia/Calcutta".
            'timezone' => ['required', 'string', 'max:64', 'timezone:all_with_bc'],
        ];
    }
}
