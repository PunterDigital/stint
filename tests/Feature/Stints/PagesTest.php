<?php

namespace Tests\Feature\Stints;

use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

class PagesTest extends StintTestCase
{
    public function test_every_signed_in_page_gets_the_state_and_a_small_user(): void
    {
        $this->user->forceFill(['two_factor_secret' => encrypt('secret')])->save();
        $this->stint('Emails', '2026-12-15 11:00:00', null);

        foreach (['/' => 'Timer', '/history' => 'History', '/settings/profile' => 'settings/Profile'] as $url => $component) {
            $this->get($url)->assertOk()->assertInertia(fn (Assert $page) => $page
                ->component($component)
                ->where('auth.user', ['id' => $this->user->id, 'name' => $this->user->name, 'email' => $this->user->email, 'timezone' => 'Europe/London'])
                ->where('stint.running.title', 'Emails')
                ->has('stint.known', 1));
        }
    }

    public function test_guests_get_neither(): void
    {
        auth()->logout();

        $this->get('/login')->assertInertia(fn (Assert $page) => $page->where('auth.user', null)->where('stint', null));
    }

    public function test_the_timezone_is_kept_when_it_exists(): void
    {
        $this->putJson('/data/timezone', ['timezone' => 'America/New_York'])->assertNoContent();
        $this->assertSame('America/New_York', $this->user->refresh()->timezone);

        // Chrome's name for Asia/Kolkata.
        $this->putJson('/data/timezone', ['timezone' => 'Asia/Calcutta'])->assertNoContent();

        foreach (['Mars/Base', '', '+02:00', ['UTC']] as $wrong) {
            $this->putJson('/data/timezone', ['timezone' => $wrong])->assertUnprocessable();
        }
        $this->assertSame('Asia/Calcutta', $this->user->refresh()->timezone);
    }

    public function test_a_new_user_starts_in_utc(): void
    {
        $this->assertSame('UTC', User::factory()->create()->timezone);
    }
}
