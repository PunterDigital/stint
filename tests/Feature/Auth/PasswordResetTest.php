<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Fortify\Features;
use Tests\TestCase;

class PasswordResetTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->skipUnlessFortifyHas(Features::resetPasswords());
    }

    public function test_reset_password_link_screen_can_be_rendered()
    {
        $response = $this->get(route('password.request'));

        $response->assertOk();
    }

    public function test_reset_password_link_can_be_requested()
    {
        Notification::fake();

        $user = User::factory()->create();

        $this->post(route('password.email'), ['email' => $user->email]);

        Notification::assertSentTo($user, ResetPassword::class);
    }

    public function test_reset_password_screen_can_be_rendered()
    {
        Notification::fake();

        $user = User::factory()->create();

        $this->post(route('password.email'), ['email' => $user->email]);

        Notification::assertSentTo($user, ResetPassword::class, function ($notification) {
            $response = $this->get(route('password.reset', $notification->token));

            $response->assertOk();

            return true;
        });
    }

    public function test_password_can_be_reset_with_valid_token()
    {
        Notification::fake();

        $user = User::factory()->create();

        $this->post(route('password.email'), ['email' => $user->email]);

        Notification::assertSentTo($user, ResetPassword::class, function ($notification) use ($user) {
            $response = $this->post(route('password.update'), [
                'token' => $notification->token,
                'email' => $user->email,
                'password' => 'password',
                'password_confirmation' => 'password',
            ]);

            $response
                ->assertSessionHasNoErrors()
                ->assertRedirect(route('login'));

            return true;
        });
    }

    public function test_password_cannot_be_reset_with_invalid_token(): void
    {
        $user = User::factory()->create();

        $response = $this->post(route('password.update'), [
            'token' => 'invalid-token',
            'email' => $user->email,
            'password' => 'newpassword123',
            'password_confirmation' => 'newpassword123',
        ]);

        $response->assertSessionHasErrors('email');
    }

    public function test_the_answer_does_not_say_who_has_an_account(): void
    {
        Notification::fake();
        $user = User::factory()->create();

        $known = $this->from('/forgot-password')->post('/forgot-password', ['email' => $user->email])->assertSessionHasNoErrors();
        $status = session('status');
        $unknown = $this->from('/forgot-password')->post('/forgot-password', ['email' => 'nobody@example.com'])->assertSessionHasNoErrors();

        $this->assertNotEmpty($status);
        $this->assertSame($status, session('status'));
        $this->assertSame($known->headers->get('Location'), $unknown->headers->get('Location'));
    }

    public function test_a_link_that_does_not_work_gets_one_answer(): void
    {
        $user = User::factory()->create();

        foreach ([$user->email, 'nobody@example.com'] as $email) {
            $this->from('/reset-password/x')->post('/reset-password', [
                'token' => 'x', 'email' => $email, 'password' => 'new-password', 'password_confirmation' => 'new-password',
            ])->assertRedirect('/reset-password/x')->assertSessionHasErrors(['email' => trans('passwords.token')]);
        }
    }

    public function test_new_passwords_are_limited_per_address(): void
    {
        $form = ['token' => 'x', 'password' => 'new-password', 'password_confirmation' => 'new-password'];

        for ($i = 0; $i < 5; $i++) {
            $this->post('/reset-password', [...$form, 'email' => "a$i@example.com"])->assertSessionHasErrors(['email' => trans('passwords.token')]);
        }

        $this->post('/reset-password', [...$form, 'email' => 'b@example.com'])->assertSessionHasErrors(['email' => 'Too many attempts. Try again in 1 min.']);
    }

    public function test_reset_mails_are_limited_per_address(): void
    {
        Notification::fake();

        for ($i = 0; $i < 3; $i++) {
            $this->post('/forgot-password', ['email' => "a$i@example.com"])->assertSessionHasNoErrors();
        }

        $this->post('/forgot-password', ['email' => 'b@example.com'])->assertSessionHasErrors(['email' => 'Too many attempts. Try again in 1 min.']);
    }
}
