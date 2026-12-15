<?php

namespace App\Http\Requests\Stints;

use App\Models\User;
use App\Stints\HistoryFilter;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;

class HistoryRequest extends FormRequest
{
    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'from' => ['nullable', 'date_format:Y-m-d', 'after:1970-01-01', 'before:2101-01-01'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after:1970-01-01', 'before:2101-01-01'],
            'tag' => ['nullable', 'string', 'max:40'],
            'q' => ['nullable', 'string', 'max:200'],
            'cursor' => ['nullable', 'string', 'regex:/^\d{1,11}_[0-9a-f-]{36}$/D'],
        ];
    }

    public function owner(): User
    {
        return $this->user() ?? abort(401);
    }

    public function filter(): HistoryFilter
    {
        return new HistoryFilter(
            from: $this->text('from'),
            to: $this->text('to'),
            tag: $this->text('tag'),
            search: $this->text('q'),
        );
    }

    /** @return array{CarbonImmutable, string}|null the start and id of the last stint on the page before */
    public function lastSeen(): ?array
    {
        $cursor = $this->text('cursor');

        if ($cursor === null) {
            return null;
        }

        [$timestamp, $id] = explode('_', $cursor, 2);

        return [CarbonImmutable::createFromTimestampUTC((int) $timestamp), $id];
    }

    private function text(string $key): ?string
    {
        return $this->filled($key) ? $this->string($key)->toString() : null;
    }
}
