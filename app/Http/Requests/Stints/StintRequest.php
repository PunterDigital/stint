<?php

namespace App\Http\Requests\Stints;

use App\Models\User;
use App\Stints\Moment;
use App\Stints\NewStint;
use App\Stints\TagName;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** What starting, adding and editing a stint have in common. */
abstract class StintRequest extends FormRequest
{
    protected function prepareForValidation(): void
    {
        if (is_string($this->input('title'))) {
            $this->merge(['title' => Str::squish($this->input('title'))]);
        }

        if (is_string($this->input('id'))) {
            $this->merge(['id' => Str::lower($this->input('id'))]);
        }
    }

    /** @return array<string, array<int, mixed>> */
    protected function newStintRules(): array
    {
        return [
            'id' => ['required', 'uuid'],
            'source' => ['nullable', Rule::in(['web', 'voice', 'api'])],
            'title' => ['required', ...$this->titleRules()],
            ...$this->detailRules(),
        ];
    }

    /** @return array<int, mixed> */
    protected function titleRules(): array
    {
        return ['string', 'max:200'];
    }

    /** @return array<string, array<int, mixed>> */
    protected function detailRules(): array
    {
        return [
            // More than five, or odd characters, isn't an error: TagName tidies the list.
            'tags' => ['nullable', 'array', 'max:50'],
            'tags.*' => ['nullable', 'string', 'max:200'],
            'planned_minutes' => ['nullable', 'integer', 'between:1,720'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'title.required' => 'Give it a name.',
            'title.max' => 'That name is too long: 200 characters is the most.',
            'planned_minutes.*' => 'The box has to be between 1 and 720 minutes.',
        ];
    }

    public function owner(): User
    {
        return $this->user() ?? abort(401);
    }

    protected function newStint(): NewStint
    {
        return new NewStint(
            title: $this->string('title')->toString(),
            tags: $this->tagNames(),
            id: $this->string('id')->toString(),
            startedAt: $this->moment('started_at'),
            endedAt: $this->moment('ended_at'),
            plannedMinutes: $this->plannedMinutes(),
            source: $this->string('source')->toString() ?: 'web',
        );
    }

    /** @return list<string> */
    protected function tagNames(): array
    {
        return TagName::list((array) $this->input('tags', []));
    }

    protected function plannedMinutes(): ?int
    {
        return $this->filled('planned_minutes') ? $this->integer('planned_minutes') : null;
    }

    protected function moment(string $field): ?CarbonImmutable
    {
        return $this->filled($field) ? Moment::parse($this->string($field)->toString()) : null;
    }
}
