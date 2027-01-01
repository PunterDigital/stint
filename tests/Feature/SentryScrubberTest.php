<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use RuntimeException;
use Sentry\ClientBuilder;
use Sentry\Event;
use Sentry\HttpClient\HttpClientInterface;
use Sentry\Options;
use Sentry\Serializer\PayloadSerializer;
use Sentry\State\HubInterface;
use Sentry\Transport\Result;
use Sentry\Transport\ResultStatus;
use Sentry\Transport\TransportInterface;
use Tests\TestCase;

/**
 * What reaches Sentry: the real SDK with the app's own config, and a transport that keeps the
 * events instead of sending them. Events hold the source lines around an error, this file's too:
 * the secrets are written in two parts, so only a real leak matches.
 */
class SentryScrubberTest extends TestCase
{
    use RefreshDatabase;

    private const string DSN = 'https://key@sentry.invalid/1';

    /** @var list<Event> */
    private array $sent = [];

    /** The SDK only hooks into requests when it has an address while the app starts. */
    public function createApplication(): Application
    {
        $before = [$_ENV['SENTRY_LARAVEL_DSN'] ?? null, $_SERVER['SENTRY_LARAVEL_DSN'] ?? null];
        $_ENV['SENTRY_LARAVEL_DSN'] = $_SERVER['SENTRY_LARAVEL_DSN'] = self::DSN;

        try {
            $app = parent::createApplication();
        } finally {
            [$_ENV['SENTRY_LARAVEL_DSN'], $_SERVER['SENTRY_LARAVEL_DSN']] = [$before[0] ?? '', $before[1] ?? ''];
        }

        // The app's own client, options and all, with only the transport replaced.
        $hub = $app->make(HubInterface::class);
        $options = $hub->getClient()->getOptions();
        $hub->bindClient((new ClientBuilder($options))->setTransport($this->transport())->getClient());

        return $app;
    }

    public function test_an_error_leaves_out_everything_personal(): void
    {
        $user = User::factory()->create(['email' => 'sam'.'@example.com', 'name' => 'Sam'.' Example']);
        Route::middleware('web')->post('/sentry-test/reset-password/{token}', function (): void {
            Log::error('Typed LOG'.'-VALUE', ['title' => 'CONTEXT'.'-VALUE']);
            (fn (string $title) => throw new RuntimeException('Could not read '.$title, previous: new RuntimeException('From '.$title)))(request('title'));
        });

        $this->actingAs($user)
            ->withUnencryptedCookie('plain', 'COOKIE'.'-VALUE')
            ->withToken('BEARER'.'-VALUE')
            ->withServerVariables(['REMOTE_ADDR' => '203.0.113'.'.77'])
            ->post('/sentry-test/reset-password/LINK'.'-TOKEN?q=QUERY'.'-VALUE', ['title' => 'Call'.' the dentist', 'password' => 'PASSWORD'.'-VALUE'], [
                'User-Agent' => 'Test browser', 'X-Forwarded-For' => '203.0.113'.'.78', 'Referer' => 'https://stint.test/history?q=REFERER'.'-VALUE',
            ])
            ->assertServerError();

        $payload = $this->payload();

        foreach ([
            'sam'.'@example.com', 'Sam'.' Example', 'LOG'.'-VALUE', 'CONTEXT'.'-VALUE', 'COOKIE'.'-VALUE', 'BEARER'.'-VALUE', '203.0.113'.'.7',
            'LINK'.'-TOKEN', 'QUERY'.'-VALUE', 'Call'.' the dentist', 'PASSWORD'.'-VALUE', 'REFERER'.'-VALUE',
        ] as $secret) {
            $this->assertStringNotContainsString($secret, $payload);
        }

        // Still enough to find the bug with.
        foreach (['RuntimeException', '/sentry-test/reset-password/{token}', 'Test browser', 'SentryScrubberTest.php'] as $useful) {
            $this->assertStringContainsString($useful, $payload);
        }
    }

    public function test_a_failed_query_is_sent_without_its_values(): void
    {
        Route::get('/sentry-test', fn () => DB::select('select * from no_such_table where title = ?', ['Call'.' the dentist']));

        $this->get('/sentry-test')->assertServerError();

        $payload = $this->payload();
        $this->assertStringNotContainsString('Call'.' the dentist', $payload);
        $this->assertStringContainsString('select * from no_such_table where title = ?', $payload);
    }

    public function test_only_errors_are_sent(): void
    {
        $this->get('/login')->assertOk();
        $this->get('/no-such-page')->assertNotFound();
        $this->post('/login', ['email' => 'nobody@example.com', 'password' => 'not-it'])->assertSessionHasErrors();

        $this->assertSame([], $this->sent);
    }

    /** The real transport this time, with an HTTP client that must stay unused. */
    public function test_without_an_address_nothing_is_sent(): void
    {
        $http = $this->createMock(HttpClientInterface::class);
        $http->expects($this->never())->method('sendRequest');
        $hub = $this->app->make(HubInterface::class);
        $options = new Options(['dsn' => null, 'before_send' => config('sentry.before_send')]);
        $hub->bindClient((new ClientBuilder($options))->setHttpClient($http)->getClient());
        Route::get('/sentry-test', fn () => throw new RuntimeException('Broken'));

        $this->get('/sentry-test')->assertServerError();
        $hub->getClient()->flush();
    }

    private function payload(): string
    {
        $this->assertNotEmpty($this->sent, 'Nothing was sent to Sentry.');
        $serializer = new PayloadSerializer(new Options(['dsn' => self::DSN]));

        return stripslashes(implode("\n", array_map($serializer->serialize(...), $this->sent)));
    }

    private function transport(): TransportInterface
    {
        return new class(function (Event $event): void {
            $this->sent[] = $event;
        }) implements TransportInterface
        {

            public function __construct(private \Closure $keep) {}

            public function send(Event $event): Result
            {
                ($this->keep)($event);

                return new Result(ResultStatus::success(), $event);
            }

            public function close(?int $timeout = null): Result
            {
                return new Result(ResultStatus::success());
            }
        };
    }
}
