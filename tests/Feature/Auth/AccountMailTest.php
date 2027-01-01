<?php

namespace Tests\Feature\Auth;

use App\Auth\AccountMail;
use App\Models\User;
use App\Notifications\AccountNotice;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Notifications\ChannelManager;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\RateLimiter;
use Laravel\Fortify\Contracts\TwoFactorAuthenticationProvider;
use Symfony\Component\Mailer\Exception\TransportException;
use Tests\TestCase;

class AccountMailTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        Notification::fake();
        $this->withoutDefer();
        $this->user = User::factory()->create(['email' => 'you@example.com', 'timezone' => 'Europe/London']);
    }

    /** @param  list<string>  $subjects */
    private function assertMailed(string $address, array $subjects): void
    {
        $sent = [];
        Notification::assertSentOnDemandTimes(AccountNotice::class, count($subjects));
        Notification::assertSentOnDemand(AccountNotice::class, function (AccountNotice $notice, array $channels, AnonymousNotifiable $to) use (&$sent, $address): bool {
            $this->assertSame($address, $to->routes['mail']);
            $sent[] = $notice->subject;

            return true;
        });
        $this->assertSame($subjects, $sent);
    }

    /** Fortify's own limit of five a minute would stop it before this does. */
    private function failToSignIn(int $times, string $email = 'you@example.com'): void
    {
        for ($i = 0; $i < $times; $i++) {
            $this->travel(13)->seconds();
            $this->post('/login', ['email' => $email, 'password' => 'not-it'])->assertSessionHasErrors('email');
        }
    }

    public function test_a_new_password_in_settings(): void
    {
        $this->actingAs($this->user)->put('/settings/password', [
            'current_password' => 'password', 'password' => 'another-password', 'password_confirmation' => 'another-password',
        ])->assertSessionHasNoErrors();

        $this->assertMailed('you@example.com', ['Your password was changed']);
    }

    public function test_a_new_password_through_an_emailed_link(): void
    {
        $this->post('/reset-password', [
            'token' => Password::createToken($this->user), 'email' => 'you@example.com',
            'password' => 'another-password', 'password_confirmation' => 'another-password',
        ])->assertSessionHasNoErrors();

        $this->assertMailed('you@example.com', ['Your password was changed']);
    }

    public function test_a_new_address_is_told_to_the_old_one(): void
    {
        $this->actingAs($this->user)->patch('/settings/profile', [
            'name' => 'You', 'email' => 'new@example.com', 'current_password' => 'password',
        ])->assertSessionHasNoErrors();

        $this->assertSame('new@example.com', $this->user->refresh()->email);
        $this->assertMailed('you@example.com', ['Your email address was changed']);
    }

    public function test_a_new_name_sends_nothing(): void
    {
        $this->actingAs($this->user)->patch('/settings/profile', ['name' => 'Someone', 'email' => 'you@example.com'])->assertSessionHasNoErrors();

        Notification::assertNothingSent();
    }

    public function test_twenty_failed_sign_ins_in_an_hour_are_one_email_a_day(): void
    {
        $this->failToSignIn(19);
        Notification::assertNothingSent();

        $this->failToSignIn(5);
        $this->assertMailed('you@example.com', ['20 failed sign-ins']);

        $this->travel(2)->hours();
        $this->failToSignIn(25);
        $this->assertMailed('you@example.com', ['20 failed sign-ins']);

        $this->travel(1)->day();
        $this->failToSignIn(20);
        $this->assertMailed('you@example.com', ['20 failed sign-ins', '20 failed sign-ins']);
    }

    public function test_fewer_tries_an_hour_and_unknown_addresses_send_nothing(): void
    {
        $this->failToSignIn(15);
        $this->travel(61)->minutes();
        $this->failToSignIn(15);
        $this->failToSignIn(25, 'nobody@example.com');

        Notification::assertNothingSent();
    }

    public function test_wrong_codes_after_the_right_password_count_too(): void
    {
        $user = User::factory()->withTwoFactor()->create(['email' => 'two@example.com', 'two_factor_secret' => encrypt(app(TwoFactorAuthenticationProvider::class)->generateSecretKey())]);
        RateLimiter::increment('failed-sign-ins:'.$user->id, 3600, AccountMail::FAILED_TRIES - 1);

        $this->post('/login', ['email' => 'two@example.com', 'password' => 'password'])->assertRedirect('/two-factor-challenge');
        $this->post('/two-factor-challenge', ['code' => '000000'])->assertSessionHasErrors('code');

        $this->assertMailed('two@example.com', ['20 failed sign-ins']);
    }

    public function test_a_mail_server_that_does_not_answer_stops_nothing(): void
    {
        Notification::swap(new ChannelManager($this->app));
        $this->withDefer();
        Exceptions::fake();
        Mail::shouldReceive('mailer')->andThrow(new TransportException('No answer'));

        $this->actingAs($this->user)->put('/settings/password', [
            'current_password' => 'password', 'password' => 'another-password', 'password_confirmation' => 'another-password',
        ])->assertSessionHasNoErrors()->assertRedirect();

        Exceptions::assertReported(TransportException::class);
        $this->assertTrue(password_verify('another-password', $this->user->refresh()->password));
    }

    public function test_what_the_email_says(): void
    {
        $this->travelTo('2026-07-01 12:00:00');
        AccountMail::passwordChanged($this->user);

        Notification::assertSentOnDemand(AccountNotice::class, function (AccountNotice $notice): bool {
            $mail = $notice->toMail();
            $this->assertSame(config('app.name').': Your password was changed', $mail->subject);
            $this->assertSame('This happened on 1 July 2026, 13:00.', $mail->introLines[0]);

            return true;
        });
    }
}
