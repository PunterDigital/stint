<?php

namespace Tests\Feature;

use App\Http\Middleware\SecurityHeaders;
use App\Http\TrustedHosts;
use App\Models\User;
use App\Support\ClientNetwork;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Schema;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class HardeningTest extends TestCase
{
    use RefreshDatabase;

    private function assertHeaders(TestResponse $response): void
    {
        $response->assertHeader('Strict-Transport-Security', 'max-age=31536000');
        $response->assertHeader('Content-Security-Policy', SecurityHeaders::CONTENT_SECURITY_POLICY);
        $this->assertMatchesRegularExpression(
            "/^script-src 'self' 'nonce-[A-Za-z0-9]{40}'; connect-src 'self'; form-action 'self'$/",
            (string) $response->headers->get('Content-Security-Policy-Report-Only'),
        );
        $response->assertHeader('X-Content-Type-Options', 'nosniff');
        $response->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        $response->assertHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()');
    }

    public function test_every_answer_has_the_security_headers(): void
    {
        $this->assertHeaders($this->get('/login')->assertOk());
        $this->assertHeaders($this->get('/')->assertRedirect('/login'));
        $this->assertHeaders($this->get('/no-such-page')->assertNotFound());
        $this->assertHeaders($this->get('/version')->assertOk());
        $this->assertHeaders($this->get('/up')->assertOk());
        $this->assertHeaders($this->get('/api/now')->assertUnauthorized());

        $this->actingAs(User::factory()->create());
        $this->assertHeaders($this->get('/')->assertOk());
        $this->assertHeaders($this->get('/data/state')->assertOk());
        $this->assertHeaders($this->get('/history/export')->assertOk());
    }

    public function test_every_script_that_runs_carries_the_nonce_of_its_own_answer(): void
    {
        $nonces = [];

        foreach ([1, 2] as $visit) {
            $page = $this->get('/login')->assertOk();
            preg_match("/'nonce-(\w+)'/", (string) $page->headers->get('Content-Security-Policy-Report-Only'), $policy);
            preg_match_all('/<script\b(?![^>]*application\/json)[^>]*>/', (string) $page->getContent(), $scripts);

            $this->assertNotEmpty($scripts[0]);
            foreach ($scripts[0] as $script) {
                $this->assertStringContainsString('nonce="'.$policy[1].'"', $script);
            }
            $nonces[] = $policy[1];
        }

        $this->assertNotSame($nonces[0], $nonces[1]);
    }

    /** Only Cloudflare may say who the visitor is; anyone else's headers are ignored. */
    #[TestWith(['162.158.1.20', '203.0.113.7', true])]
    #[TestWith(['2606:4700:10::ac43:1', '203.0.113.7', true])]
    #[TestWith(['198.51.100.9', '198.51.100.9', false])]
    #[TestWith(['127.0.0.1', '127.0.0.1', false])]
    public function test_the_visitors_address(string $from, string $ip, bool $secure): void
    {
        Route::get('/_test/ip', fn (Request $request) => ['ip' => $request->ip(), 'secure' => $request->secure(), 'host' => $request->getHost()]);

        $this->call('GET', '/_test/ip', server: [
            'REMOTE_ADDR' => $from,
            'HTTP_X_FORWARDED_FOR' => '192.0.2.66, 203.0.113.7',
            'HTTP_X_FORWARDED_PROTO' => 'https',
            'HTTP_X_FORWARDED_HOST' => 'evil.example',
        ])->assertExactJson(['ip' => $ip, 'secure' => $secure, 'host' => 'localhost']);
    }

    /** Cloudflare names the visitor in a header of its own; without it, the entry it added last counts. */
    #[TestWith(['162.158.1.20', '203.0.113.7', '203.0.113.7', '203.0.113.7'])]
    #[TestWith(['162.158.1.20', '203.0.113.7', '192.0.2.66, 2a06:98c0:3600::103', '203.0.113.7'])]
    #[TestWith(['162.158.1.20', '203.0.113.7', 'nonsense', '203.0.113.7'])]
    #[TestWith(['2606:4700:10::ac43:1', '2001:db8::7', '192.0.2.66', '2001:db8::7'])]
    #[TestWith(['162.158.1.20', null, '192.0.2.66, 2a06:98c0:3600::103', '2a06:98c0:3600::103'])]
    #[TestWith(['198.51.100.9', '203.0.113.7', '203.0.113.6', '198.51.100.9'])]
    public function test_the_address_cloudflare_names_counts(string $from, ?string $named, string $list, string $ip): void
    {
        Route::get('/_test/ip', fn (Request $request) => ['ip' => $request->ip()]);

        $this->call('GET', '/_test/ip', server: array_filter([
            'REMOTE_ADDR' => $from,
            'HTTP_X_FORWARDED_FOR' => $list,
            'HTTP_CF_CONNECTING_IP' => $named,
        ]))->assertExactJson(['ip' => $ip]);
    }

    public function test_limits_count_an_ipv6_network_as_one_visitor(): void
    {
        $this->assertSame('2001:db8:1:2::/64', ClientNetwork::of('2001:0DB8:0001:0002:aaaa::1'));
        $this->assertSame('192.0.2.1', ClientNetwork::of('::ffff:192.0.2.1'));
        $this->assertSame('192.0.2.1', ClientNetwork::of('192.0.2.1'));
        $this->assertSame('', ClientNetwork::of(null));

        $signIn = fn (string $address) => $this->withServerVariables(['REMOTE_ADDR' => $address])
            ->postJson('/login', ['email' => 'nobody@example.com', 'password' => 'not-the-password']);

        for ($i = 1; $i <= 5; $i++) {
            $signIn("2001:db8:1:2::{$i}")->assertUnprocessable();
        }

        $signIn('2001:db8:1:2:ffff::1')->assertTooManyRequests();
        $signIn('2001:db8:1:3::1')->assertUnprocessable();
    }

    /** Laravel checks the host only outside tests, so this one says it is the live site. */
    #[TestWith(['stint.shaypunter.co.uk', true])]
    #[TestWith(['STINT.shaypunter.co.uk', true])]
    #[TestWith(['localhost', true])]
    #[TestWith(['from-app-url.example', true])]
    #[TestWith(['evil.example', false])]
    #[TestWith(['a.stint.shaypunter.co.uk', false])]
    #[TestWith(['stint.shaypunter.co.uk.evil.example', false])]
    #[TestWith(['stintxshaypunter.co.uk', false])]
    public function test_only_our_own_hosts_are_answered(string $host, bool $ours): void
    {
        config(['app.url' => 'http://from-app-url.example:8000']);
        $this->app['env'] = 'production';

        try {
            foreach (['/login', '/up', '/version', '/no-such-page'] as $path) {
                $answer = $this->get("https://{$host}{$path}");
                $this->assertSame(! $ours, $answer->status() === 400, $path);

                if ($ours) {
                    $this->assertHeaders($answer);
                }
            }
        } finally {
            Request::setTrustedHosts([]);
        }
    }

    public function test_a_wrong_app_url_does_not_take_the_live_site_down(): void
    {
        foreach (['', 'not a url', 'http://localhost'] as $url) {
            config(['app.url' => $url]);
            $this->assertContains('^stint\.shaypunter\.co\.uk$', TrustedHosts::patterns());
        }
    }

    /** SQLite takes a name of any length; MySQL stops the migration half way over 64. */
    public function test_index_names_fit_mysql(): void
    {
        foreach (Schema::getTableListing(schemaQualified: false) as $table) {
            foreach (Schema::getIndexes($table) as $index) {
                $this->assertLessThanOrEqual(64, strlen($index['name']));
            }

            foreach (Schema::getForeignKeys($table) as $key) {
                $this->assertLessThanOrEqual(64, strlen($table.'_'.implode('_', $key['columns']).'_foreign'));
            }
        }
    }

    #[TestWith(['/login'])]
    #[TestWith(['/reset-password'])]
    #[TestWith(['/forgot-password'])]
    public function test_a_list_where_text_belongs_is_refused(string $path): void
    {
        $this->postJson($path, ['email' => ['x'], 'password' => 'password', 'token' => 'x'])->assertUnprocessable();
    }

    public function test_signed_in_pages_are_never_kept_by_the_browser(): void
    {
        $this->assertStringNotContainsString('no-store', (string) $this->get('/login')->headers->get('Cache-Control'));

        $this->actingAs(User::factory()->create());

        foreach (['/', '/history', '/settings/profile', '/data/state'] as $path) {
            $this->get($path)->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        }
    }
}
