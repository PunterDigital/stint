<?php

namespace Tests\Feature;

use App\Models\Stint;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class WidgetApiTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private string $token;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-12-15 12:00:00');
        $this->user = User::factory()->create(['timezone' => 'Europe/London']);
        $this->token = $this->user->createToken('iPhone', ['widget'])->plainTextToken;
    }

    /** @param  array<string, string>  $headers */
    private function send(string $method, string $path, string $body = '', array $headers = []): TestResponse
    {
        // The guard remembers who it found, and each request here is a new one.
        $this->app['auth']->forgetGuards();

        return $this->call($method, '/api/'.$path, [], [], [], $this->transformHeadersToServerVars([
            'Authorization' => 'Bearer '.$this->token,
            'Accept' => '*/*',
            ...$headers,
        ]), $body);
    }

    private function past(string $title, int $daysAgo, int $minutes): Stint
    {
        $start = now()->subDays($daysAgo);

        return Stint::factory()->for($this->user)->create(['title' => $title, 'started_at' => $start, 'ended_at' => $start->addMinutes($minutes)]);
    }

    public function test_start_reads_the_line_and_says_what_is_usual(): void
    {
        $this->past('Write report', 2, 30);
        $this->past('write report', 1, 40);

        $this->send('POST', 'start', '{"text":"write report #deep for 25 minutes"}', ['Content-Type' => 'application/json'])
            ->assertCreated()->assertExactJson([
                'message' => 'Started Write report, 25 min planned. Usually 35 min.',
                'running' => true, 'title' => 'Write report', 'tags' => ['deep'], 'color' => 'cobalt',
                'started_at' => '2026-12-15T12:00:00Z', 'elapsed_seconds' => 0, 'planned_minutes' => 25, 'typical_seconds' => 2100,
            ]);

        $this->assertSame('api', Stint::whereNull('ended_at')->sole()->source);
    }

    public function test_the_raw_body_works_however_it_is_labelled(): void
    {
        foreach ([
            ['Write report', 'text/plain'],
            ['Write report', 'application/x-www-form-urlencoded'],
            ['Write report', 'application/json'],
            ['"Write report"', 'application/json'],
            ["Write report\n", 'application/octet-stream'],
        ] as [$body, $type]) {
            $this->send('POST', 'start', $body, ['Content-Type' => $type])->assertCreated()->assertJsonPath('title', 'Write report');
        }

        $this->send('POST', 'start?text=Emails')->assertJsonPath('title', 'Emails');
    }

    public function test_start_without_a_task_says_what_to_do(): void
    {
        foreach (['', '{}', '{"text":""}', '{"text":["a"]}', '{"title":"Write report"}', ' '] as $body) {
            $this->send('POST', 'start', $body, ['Content-Type' => 'application/json'])
                ->assertUnprocessable()->assertJsonPath('message', 'Say what you are starting, for example "Write report".');
        }

        $this->assertSame(0, Stint::count());
    }

    public function test_a_very_long_line_is_cut(): void
    {
        $this->send('POST', 'start', str_repeat('word ', 5000))->assertCreated();

        $this->assertLessThanOrEqual(200, mb_strlen(Stint::sole()->title));
    }

    public function test_stop(): void
    {
        $this->send('POST', 'stop')->assertOk()->assertJsonPath('message', 'Nothing was running.')->assertJsonPath('running', false);

        $this->send('POST', 'start', 'Write report');
        $this->travel(24)->minutes();

        $this->send('POST', 'stop')->assertOk()->assertExactJson([
            'message' => 'Stopped Write report after 24 min.',
            'running' => false, 'title' => null, 'tags' => [], 'color' => null, 'started_at' => null,
            'elapsed_seconds' => 0, 'planned_minutes' => null, 'typical_seconds' => null,
        ]);
    }

    public function test_toggle_stops_and_starts_the_last_task_again(): void
    {
        $this->send('POST', 'toggle')->assertOk()->assertJsonPath('message', 'Nothing to start again yet.');

        $this->send('POST', 'start', 'Emails #admin');
        $this->travel(65)->minutes();
        $this->send('POST', 'toggle')->assertOk()->assertJsonPath('message', 'Stopped Emails after 1 h 05 min.');
        $this->travel(5)->minutes();
        $this->send('POST', 'toggle')->assertOk()
            ->assertJsonPath('message', 'Started Emails. Usually 1 h 05 min.')->assertJsonPath('running', true)->assertJsonPath('tags', ['admin']);

        $this->assertSame(2, Stint::count());
    }

    public function test_now(): void
    {
        $this->send('GET', 'now')->assertOk()->assertJsonPath('message', 'Nothing is running.')->assertJsonPath('running', false);

        $this->past('Write report', 1, 35);
        $this->send('POST', 'start', 'Write report');
        $this->travel(12)->minutes();

        $this->send('GET', 'now')->assertOk()
            ->assertJsonPath('message', 'Write report, 12 min so far. Usually 35 min.')
            ->assertJsonPath('elapsed_seconds', 720)->assertJsonPath('typical_seconds', 2100);
    }

    public function test_plain_text_gets_only_the_message(): void
    {
        $plain = ['Accept' => 'text/plain'];

        $started = $this->send('POST', 'start', 'Write report', $plain)->assertCreated()->assertHeader('Content-Type', 'text/plain; charset=UTF-8');
        $this->assertSame('Started Write report.', $started->getContent());
        $this->assertSame('Say what you are starting, for example "Write report".', $this->send('POST', 'start', '', $plain)->assertUnprocessable()->getContent());

        $this->token = 'wrong';
        $this->assertStringStartsWith('This token does not work.', (string) $this->send('GET', 'now', '', $plain)->assertUnauthorized()->getContent());
    }

    public function test_only_a_widget_token_opens_the_api(): void
    {
        $this->token = $this->user->createToken('other', ['something'])->plainTextToken;
        $this->send('GET', 'now')->assertForbidden()->assertExactJson(['message' => 'This token is not for widgets. Make one in Stint, under Settings, Widgets.']);

        $this->token = '';
        $this->send('GET', 'now')->assertUnauthorized()->assertExactJson(['message' => 'This token does not work. Make a new one in Stint, under Settings, Widgets.']);

        // Signed in on the site is not enough, and a token doesn't open the site.
        $this->app['auth']->forgetGuards();
        $this->actingAs($this->user, 'web')->getJson('/api/now')->assertUnauthorized();
        $this->app['auth']->forgetGuards();
        $this->app['auth']->shouldUse('web');
        $this->flushSession();
        $this->getJson('/data/state', ['Authorization' => 'Bearer '.$this->user->createToken('x', ['widget'])->plainTextToken])->assertUnauthorized();
    }

    public function test_a_token_only_reaches_its_own_stints(): void
    {
        $theirs = Stint::factory()->running()->create(['title' => 'Secret']);

        $this->send('GET', 'now')->assertJsonPath('running', false)->assertDontSee('Secret');
        $this->send('POST', 'stop')->assertJsonPath('message', 'Nothing was running.');
        $this->send('POST', 'toggle')->assertJsonPath('running', false);
        $this->assertNull($theirs->refresh()->ended_at);
    }

    public function test_sixty_requests_a_minute_for_each_token(): void
    {
        for ($i = 0; $i < 60; $i++) {
            $this->send('GET', 'now')->assertOk();
        }
        $this->send('GET', 'now')->assertTooManyRequests()->assertExactJson(['message' => 'Too many requests. Wait a minute and try again.'])->assertHeader('Retry-After');

        $this->token = $this->user->createToken('iPad', ['widget'])->plainTextToken;
        $this->send('GET', 'now')->assertOk();
    }

    public function test_starts_and_stops_have_a_daily_limit_for_the_account_and_asking_does_not(): void
    {
        config(['stint.limits.widget_changes_per_day' => 3]);

        foreach (['toggle', 'stop', 'toggle'] as $path) {
            $this->send('POST', $path)->assertOk();
        }
        $this->token = $this->user->createToken('iPad', ['widget'])->plainTextToken;
        $this->travel(2)->minutes();
        $this->send('POST', 'stop')->assertTooManyRequests()->assertJsonPath('message', 'That was a lot for one day. Use Stint itself, or try again later.');
        $this->send('GET', 'now')->assertOk();

        $this->travel(1)->days();
        $this->send('POST', 'stop')->assertOk();
    }
}
