<?php

namespace App\Http\Requests\Stints;

use App\Enums\TagColor;
use App\Models\User;
use App\Stints\TagName;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateTagRequest extends FormRequest
{
    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:200', function (string $attribute, mixed $value, Closure $fail): void {
                if (is_string($value) && TagName::clean($value) === '') {
                    $fail('A tag needs at least one letter or digit.');
                }
            }],
            'color' => ['sometimes', 'required', Rule::enum(TagColor::class)],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['name.required' => 'Give the tag a name.'];
    }

    public function owner(): User
    {
        return $this->user() ?? abort(401);
    }

    public function tagName(): ?string
    {
        return $this->has('name') ? TagName::clean($this->string('name')->toString()) : null;
    }

    public function color(): ?TagColor
    {
        return $this->enum('color', TagColor::class);
    }
}
