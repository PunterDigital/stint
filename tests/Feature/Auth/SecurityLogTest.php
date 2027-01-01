<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Password;
use Laravel\Fortify\Events\RecoveryCodeReplaced;
use Laravel\Fortify\Events\TwoFactorAuthenticationConfirmed;
use Laravel\Fortify\Events\TwoFactorAuthenticationDisabled;
use Laravel\Passkeys\Events\PasskeyRegistered;
use Laravel\Passkeys\Passkey;
use Monolog\Handler\TestHandler;
use Tests\TestCase;

class SecurityLogTest extends TestCase
{
    use RefreshDatabase;

    private TestHandler $log;

    protected function setUp(): void
    {
        parent::setUp();

        config(['logging.channels.security' => ['driver' => 'monolog', 'handler' => TestHandler::class]]);
        $this->log = Log::channel('security')->getLogger()->getHandlers()[0];
    }

    /** @param  list<string>  $expected */
    private function assertLogged(array $expected, ?User $user): void
    {
        $records = $this->log->getRecords();

        $this->assertSame($expected, array_map(fn ($record) => $record->message, $records));
        foreach ($records as $record) {
            $this->assertSame(['user' => $user?->id, 'ip' => '127.0.0.1'], $record->context);
        }
        $this->log->clear();
    }

    public function test_signing_in_and_out(): void
    {
        $user = User::factory()->create();

        $this->post('/login', ['email' => $user->email, 'password' => 'not-it']);
        $this->assertLogged(['sign-in failed'], $user);
        $this->post('/login', ['email' => 'nobody@example.com', 'password' => 'not-it']);
        $this->assertLogged(['sign-in failed'], null);
        $this->post('/login', ['email' => $user->email, 'password' => 'password']);
        $this->assertLogged(['signed in'], $user);
        $this->post('/logout');
        $this->assertLogged(['signed out'], $user);
    }

    public function test_too_many_tries(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->post('/login', ['email' => 'nobody@example.com', 'password' => 'not-it']);
        }
        $this->log->clear();

        $this->post('/login', ['email' => 'nobody@example.com', 'password' => 'not-it'])->assertTooManyRequests()->assertHeader('Retry-After');
        $this->assertLogged(['too many sign-in tries'], null);
    }

    public function test_account_changes(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user);

        $this->patch('/settings/profile', ['name' => 'New Name', 'email' => $user->email])->assertSessionHasNoErrors();
        $this->assertLogged([], $user);
        $this->patch('/settings/profile', ['name' => 'New Name', 'email' => 'new@example.com', 'current_password' => 'password'])->assertSessionHasNoErrors();
        $this->assertLogged(['email address changed'], $user);
        $this->put('/settings/password', ['current_password' => 'password', 'password' => 'another-one-9', 'password_confirmation' => 'another-one-9'])->assertSessionHasNoErrors();
        $this->assertLogged(['password changed'], $user);
        $this->get('/history/export')->assertOk();
        $this->assertLogged(['history exported'], $user);

        $this->withSession(['auth.password_confirmed_at' => time()])->post('/settings/widgets', ['name' => 'iPhone'])->assertSessionHasNoErrors();
        $this->assertLogged(['widget token made'], $user);
        $this->delete('/settings/widgets/'.$user->tokens()->sole()->id);
        $this->assertLogged(['widget token removed'], $user);

        $this->delete('/settings/profile', ['password' => 'another-one-9'])->assertRedirect('/');
        $this->assertLogged(['signed out', 'account deleted'], $user);
    }

    public function test_a_new_password_through_a_link(): void
    {
        $user = User::factory()->create();

        $this->post('/reset-password', [
            'token' => Password::createToken($user), 'email' => $user->email,
            'password' => 'another-one-9', 'password_confirmation' => 'another-one-9',
        ])->assertSessionHasNoErrors();
        $this->assertLogged(['password changed with an emailed link'], $user);
    }

    public function test_two_factor_and_passkeys_without_their_codes_or_keys(): void
    {
        $user = User::factory()->create();

        Event::dispatch(new TwoFactorAuthenticationConfirmed($user));
        Event::dispatch(new TwoFactorAuthenticationDisabled($user));
        Event::dispatch(new RecoveryCodeReplaced($user, 'the-code-itself'));
        Event::dispatch(new PasskeyRegistered($user, new Passkey));

        $this->assertLogged(['two-factor turned on', 'two-factor turned off', 'recovery code used', 'passkey added'], $user);
    }

    public function test_a_log_that_cannot_be_written_keeps_nobody_out(): void
    {
        $user = User::factory()->create();
        // This file is no folder, so nothing can be written below it.
        $nowhere = ['driver' => 'single', 'path' => __FILE__.'/nowhere.log'];
        config(['logging.channels.security' => $nowhere, 'logging.channels.single' => $nowhere, 'logging.default' => 'single']);
        Log::forgetChannel('security');
        Log::forgetChannel('single');

        $this->post('/login', ['email' => $user->email, 'password' => 'password'])->assertRedirect('/');
        $this->assertAuthenticatedAs($user);
    }

    public function test_it_is_kept_for_fourteen_days(): void
    {
        $this->refreshApplication();

        $this->assertSame(['daily', 14], [config('logging.channels.security.driver'), config('logging.channels.security.max_files')]);
    }
}
