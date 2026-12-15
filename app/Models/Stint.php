<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Database\Factories\StintFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * One stretch of time spent on one thing. No ended_at means it's running now.
 *
 * @property string $id
 * @property int $user_id
 * @property string $title
 * @property string $title_key
 * @property CarbonImmutable $started_at
 * @property CarbonImmutable|null $ended_at
 * @property int|null $planned_minutes
 * @property string $source
 */
#[Fillable(['id', 'title', 'started_at', 'ended_at', 'planned_minutes', 'source'])]
class Stint extends Model
{
    /** @use HasFactory<StintFactory> */
    use HasFactory, HasUuids;

    protected static function booted(): void
    {
        static::saving(function (Stint $stint): void {
            $stint->title_key = self::keyFor($stint->title);
        });
    }

    /** "Reply to Emails!" and "reply to  emails" are the same task. */
    public static function keyFor(string $title): string
    {
        $key = preg_replace('/[^\p{L}\p{N}]+/u', ' ', mb_strtolower($title)) ?? '';
        $key = trim($key);

        // A title of only symbols still needs a key of its own. Lower case can be longer than the
        // title ("İ"), and the column holds 200.
        return mb_substr($key === '' ? mb_strtolower(trim($title)) : $key, 0, 200);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsToMany<Tag, $this> */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(Tag::class)->orderBy('name');
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'started_at' => 'immutable_datetime',
            'ended_at' => 'immutable_datetime',
            'planned_minutes' => 'integer',
        ];
    }
}
