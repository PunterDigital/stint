<?php

namespace Database\Seeders;

use App\Enums\TagColor;
use App\Models\Stint;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Ramsey\Uuid\Uuid;
use Random\Engine\Mt19937;
use Random\Randomizer;
use RuntimeException;

/** Six believable weeks of one person's work. The same seed gives the same weeks. */
trait SeedsHistory
{
    /** Title => [tag, usual minutes, how often it's on a weekday (0-100), box]. Days run in this order. */
    private const array WEEKDAY = [
        'Reply to emails' => ['admin', 24, 92, null],
        'Stand-up' => ['meetings', 14, 85, 15],
        'Write report' => ['deep', 58, 55, 45],
        'Review pull requests' => ['deep', 34, 64, 30],
        'Client call' => ['client-work', 47, 36, 60],
        'Fix bugs' => ['deep', 82, 58, null],
        'Plan the week' => ['admin', 28, 20, 20],
        'Design homepage' => ['client-work', 71, 38, 60],
        'Send invoices' => ['admin', 16, 16, 15],
        'Read and take notes' => ['learning', 31, 30, 30],
    ];

    private const array WEEKEND = [
        'Piano practice' => ['learning', 27, 62, 30],
        'Tidy the house' => [null, 43, 48, null],
    ];

    private const array TAGS = ['admin', 'client-work', 'deep', 'learning', 'meetings'];

    private function person(string $name, string $email, string $timezone): User
    {
        if (app()->isProduction()) {
            throw new RuntimeException('These accounts have a known password: not on the real site.');
        }

        User::query()->where('email', $email)->first()?->delete();

        return User::query()->create([
            'name' => $name,
            'email' => $email,
            'password' => Hash::make('password'),
            'timezone' => $timezone,
        ]);
    }

    /** @param  CarbonImmutable  $until  nothing ends after this moment */
    private function history(User $user, int $days, CarbonImmutable $until, int $seed): void
    {
        $random = new Randomizer(new Mt19937($seed));
        $tagIds = [];

        foreach (self::TAGS as $index => $name) {
            $tagIds[$name] = $user->tags()->create(['name' => $name, 'color' => TagColor::cases()[$index]])->id;
        }

        $stints = [];
        $tagged = [];
        $today = $until->setTimezone($user->timezone)->startOfDay();

        for ($back = $days; $back >= 0; $back--) {
            $day = $today->subDays($back);
            $tasks = $day->isWeekend() ? self::WEEKEND : self::WEEKDAY;
            $clock = $day->setTime($day->isWeekend() ? 10 : 8, $random->getInt(40, 59), $random->getInt(0, 59));

            foreach ($tasks as $title => [$tag, $usual, $chance, $box]) {
                if ($random->getInt(1, 100) > $chance) {
                    continue;
                }

                $seconds = (int) round($usual * 60 * $random->getInt(62, 148) / 100);

                // Long work is sometimes split by a break: one go, two stints.
                $parts = $seconds > 50 * 60 && $random->getInt(1, 3) === 1
                    ? [intdiv($seconds * 3, 5), intdiv($seconds * 2, 5)]
                    : [$seconds];

                foreach ($parts as $part) {
                    $end = $clock->addSeconds($part);

                    if ($end->isAfter($until)) {
                        break 2;
                    }

                    $id = Uuid::uuid5(Uuid::NAMESPACE_URL, $user->email.'#'.count($stints))->toString();
                    $stints[] = [
                        'id' => $id,
                        'user_id' => $user->id,
                        'title' => $title,
                        'title_key' => Stint::keyFor($title),
                        'started_at' => $clock->utc()->toDateTimeString(),
                        'ended_at' => $end->utc()->toDateTimeString(),
                        'planned_minutes' => $random->getInt(1, 5) <= 3 ? $box : null,
                        'source' => $random->getInt(1, 5) <= 2 ? 'voice' : 'web',
                        'created_at' => $clock->utc()->toDateTimeString(),
                        'updated_at' => $end->utc()->toDateTimeString(),
                    ];

                    if ($tag !== null) {
                        $tagged[] = ['stint_id' => $id, 'tag_id' => $tagIds[$tag]];
                    }

                    $clock = $end->addSeconds($random->getInt(2 * 60, 19 * 60));
                }
            }
        }

        DB::table('stints')->insert($stints);
        DB::table('stint_tag')->insert($tagged);
    }
}
