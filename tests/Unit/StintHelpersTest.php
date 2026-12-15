<?php

namespace Tests\Unit;

use App\Auth\PasskeyOrigins;
use App\Models\Stint;
use App\Stints\Duration;
use App\Stints\KnownTasks;
use App\Stints\LocalDays;
use App\Stints\TagName;
use PHPUnit\Framework\TestCase;

class StintHelpersTest extends TestCase
{
    public function test_durations_are_written_like_on_screen(): void
    {
        $this->assertSame('under 1 min', Duration::text(59));
        $this->assertSame('1 min', Duration::text(60));
        $this->assertSame('24 min', Duration::text(24 * 60 + 59));
        $this->assertSame('1 h', Duration::text(3600));
        $this->assertSame('1 h 05 min', Duration::text(3900));
        $this->assertSame('26 h 10 min', Duration::text(26 * 3600 + 600));
    }

    public function test_tag_names_are_tidied(): void
    {
        $this->assertSame('client-work', TagName::clean('  Client   Work '));
        $this->assertSame('café_2', TagName::clean('Café_2!'));
        $this->assertSame('', TagName::clean('#-!'));
        $this->assertSame(40, mb_strlen(TagName::clean(str_repeat('é', 60))));
        $this->assertSame(['a', 'b'], TagName::list(['A', ' a ', null, '', 'b', 7]));
    }

    public function test_titles_that_mean_the_same_task_share_a_key(): void
    {
        $this->assertSame('reply to emails', Stint::keyFor('Reply to Emails!'));
        $this->assertSame(Stint::keyFor('follow-up: Anna'), Stint::keyFor('Follow up Anna'));
        $this->assertSame('!!!', Stint::keyFor(' !!! '));
        $this->assertSame(200, mb_strlen(Stint::keyFor(str_repeat('İ', 200))));
    }

    public function test_median(): void
    {
        $this->assertNull(KnownTasks::median([]));
        $this->assertSame(5, KnownTasks::median([9, 1, 5]));
        $this->assertSame(4, KnownTasks::median([9, 1, 5, 3]));
    }

    public function test_local_days_follow_the_zone_across_clock_changes(): void
    {
        $london = new LocalDays('Europe/London');

        // 23:30 UTC is already tomorrow in summer, not in winter.
        $this->assertSame('2026-07-02', $london->of((int) strtotime('2026-07-01 23:30 UTC')));
        $this->assertSame('2026-12-01', $london->of((int) strtotime('2026-12-01 23:30 UTC')));
        $this->assertSame('2026-07-02', $london->of((int) strtotime('2026-07-01 23:30 UTC')));
        // The moments around both changes of 2026.
        $this->assertSame('2026-03-29', $london->of((int) strtotime('2026-03-29 22:59 UTC')));
        $this->assertSame('2026-03-30', $london->of((int) strtotime('2026-03-29 23:00 UTC')));
        $this->assertSame('2026-10-25', $london->of((int) strtotime('2026-10-25 23:59 UTC')));
        $this->assertSame('2026-10-26', $london->of((int) strtotime('2026-10-26 00:00 UTC')));

        $hours = fn (string $day): float => $london->start($day)->diffInHours($london->end($day));
        $this->assertSame([23.0, 25.0, 24.0], [$hours('2026-03-29'), $hours('2026-10-25'), $hours('2026-12-15')]);

        $this->assertSame('2026-12-16', (new LocalDays('Pacific/Auckland'))->of((int) strtotime('2026-12-15 12:00 UTC')));
        $this->assertSame('2026-12-15', (new LocalDays('UTC'))->of((int) strtotime('2026-12-15 12:00 UTC')));
        $this->assertSame('2040-07-02', $london->of((int) strtotime('2040-07-01 23:30 UTC')));
    }

    public function test_passkeys_work_on_the_https_site_when_app_url_says_http(): void
    {
        $this->assertSame(['http://stint.example.com', 'https://stint.example.com'], PasskeyOrigins::for('http://stint.example.com'));
        $this->assertSame(['https://stint.example.com'], PasskeyOrigins::for('https://stint.example.com/', ''));
        $this->assertSame(['https://other.example.com'], PasskeyOrigins::for('http://x.test', 'https://other.example.com'));
    }
}
