<?php

namespace Tests\Feature\Settings;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

class WidgetTokensTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_page_and_a_new_token_ask_for_the_password_first(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('mine', ['widget']);
        $this->actingAs($user);

        $this->get('/settings/widgets')->assertRedirect('/user/confirm-password');
        $this->post('/settings/widgets', ['name' => 'iPhone'])->assertRedirect('/user/confirm-password');
        $this->assertSame(1, $user->tokens()->count());

        $this->post('/user/confirm-password', ['password' => 'password'])->assertSessionHasNoErrors();
        $this->get('/settings/widgets')->assertOk();

        // A widget in use never gets asked.
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/now', ['Authorization' => 'Bearer '.$token->plainTextToken])->assertOk();
    }

    public function test_a_token_ends_after_six_months_without_use(): void
    {
        $this->travelTo('2027-08-31 12:00:00');
        $user = User::factory()->create();
        $make = function (string $name, string $made, ?string $used) use ($user): string {
            $token = $user->createToken($name, ['widget']);
            $token->accessToken->forceFill(['created_at' => $made, 'last_used_at' => $used])->save();

            return $token->plainTextToken;
        };
        $ask = function (string $token) {
            $this->app['auth']->forgetGuards();

            return $this->getJson('/api/now', ['Authorization' => 'Bearer '.$token]);
        };
        $old = $make('old, in use', '2026-12-15 12:00:00', '2027-02-28 12:00:01');
        $never = $make('new, never used', '2027-02-28 12:00:01', null);
        $unused = $make('unused', '2026-12-15 12:00:00', '2027-02-28 11:59:59');
        $neverOld = $make('old, never used', '2027-02-28 11:59:59', null);

        $ask($unused)->assertUnauthorized();
        $ask($neverOld)->assertUnauthorized();
        $this->artisan('app:remove-unused-tokens')->assertSuccessful();
        $this->assertSame(['new, never used', 'old, in use'], $user->tokens()->orderBy('name')->pluck('name')->all());

        $ask($old)->assertOk();
        $ask($never)->assertOk();
        $this->travel(5)->months();
        $ask($old)->assertOk();
    }

    public function test_a_new_token_is_shown_once_and_works(): void
    {
        $this->travelTo('2026-12-15 12:00:00');
        $this->withSession(['auth.password_confirmed_at' => now()->getTimestamp()]);
        $user = User::factory()->create();

        $this->actingAs($user)->post('/settings/widgets', ['name' => 'iPhone'])->assertRedirect('/settings/widgets');
        $this->assertStringNotContainsString('stint_', json_encode(session()->all(), JSON_THROW_ON_ERROR));
        // A background request in between doesn't use it up.
        $this->getJson('/data/state')->assertOk();

        $token = null;
        $this->get('/settings/widgets')->assertInertia(function (Assert $page) use (&$token) {
            $page->component('settings/Widgets')
                ->where('apiUrl', url('/api'))
                ->has('tokens', 1)
                ->where('tokens.0.name', 'iPhone')->where('tokens.0.last_used_at', null)->where('tokens.0.created_at', '2026-12-15T12:00:00Z')
                ->missing('tokens.0.token')
                ->missing('newToken');

            // Flash data: it isn't part of the page that the browser's history keeps.
            $token = $page->toArray()['flash']['newToken'] ?? null;
        });
        $this->assertStringContainsString('|stint_', (string) $token);
        $this->assertStringNotContainsString('stint_', json_encode(session()->all(), JSON_THROW_ON_ERROR));
        $this->get('/settings/widgets')->assertInertia(fn (Assert $page) => $page->missingFlash('newToken'));

        $this->assertSame(['widget'], PersonalAccessToken::sole()->abilities);
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/now', ['Authorization' => 'Bearer '.$token])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->actingAs($user, 'web')->get('/settings/widgets')->assertInertia(fn (Assert $page) => $page->where('tokens.0.last_used_at', '2026-12-15T12:00:00Z'));
    }

    public function test_a_name_is_needed_and_ten_is_the_most(): void
    {
        $this->withSession(['auth.password_confirmed_at' => time()]);
        $user = User::factory()->create();
        $this->actingAs($user);

        $this->post('/settings/widgets', ['name' => ''])->assertSessionHasErrors('name');
        $this->post('/settings/widgets', ['name' => str_repeat('a', 61)])->assertSessionHasErrors('name');

        for ($i = 0; $i < 10; $i++) {
            $user->createToken("t$i", ['widget']);
        }
        User::factory()->create()->createToken('theirs', ['widget']);

        $this->post('/settings/widgets', ['name' => 'Eleven'])->assertSessionHasErrors(['name' => 'You have 10 tokens, which is the most. Remove one first.']);
        $this->assertSame(10, $user->tokens()->count());
    }

    public function test_only_the_owner_can_remove_a_token(): void
    {
        $user = User::factory()->create();
        $mine = $user->createToken('mine', ['widget'])->accessToken;
        $theirs = User::factory()->create()->createToken('theirs', ['widget'])->accessToken;

        $this->actingAs($user)->delete("/settings/widgets/{$theirs->id}")->assertNotFound();
        $this->delete("/settings/widgets/{$mine->id}")->assertRedirect('/settings/widgets');

        $this->assertModelExists($theirs);
        $this->assertModelMissing($mine);
    }

    public function test_tokens_go_with_the_account(): void
    {
        $user = User::factory()->create();
        $user->createToken('mine', ['widget']);

        $this->actingAs($user)->delete('/settings/profile', ['password' => 'password'])->assertRedirect('/');

        $this->assertSame(0, PersonalAccessToken::count());
    }
}
