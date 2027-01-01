<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Tests\TestCase;

class CreateUserCommandTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_asks_for_what_it_needs(): void
    {
        $this->artisan('app:create-user')
            ->expectsQuestion('Name', 'Shay')
            ->expectsQuestion('Email address', 'Me@Example.com')
            ->expectsQuestion('Password', 'a good password')
            ->expectsOutputToContain('Account made for me@example.com.')
            ->assertSuccessful();

        $this->assertTrue(Hash::check('a good password', User::sole()->password));
    }

    private function withoutTerminal(): int
    {
        return Artisan::call('app:create-user', ['--name' => 'Shay', '--email' => 'me@example.com', '--no-interaction' => true]);
    }

    public function test_without_a_terminal_it_emails_a_link_and_prints_no_secret(): void
    {
        config(['mail.default' => 'smtp']);
        Notification::fake();

        $this->assertSame(0, $this->withoutTerminal());
        $output = Artisan::output();

        $user = User::sole();
        Notification::assertSentToTimes($user, ResetPassword::class, 1);
        Notification::assertSentTo($user, function (ResetPassword $mail) use ($output, $user): bool {
            $this->assertStringContainsString('choose a password', $output);
            $this->assertStringNotContainsString($mail->token, $output);
            $this->assertTrue(Password::tokenExists($user, $mail->token));

            return true;
        });

        foreach (preg_split('/\s+/', $output) ?: [] as $word) {
            $this->assertFalse(strlen($word) > 20 && Hash::check($word, $user->password));
        }
    }

    public function test_without_a_terminal_it_needs_a_mailer_that_sends(): void
    {
        config(['mail.default' => 'log']);

        $this->assertSame(1, $this->withoutTerminal());
        $this->assertStringContainsString('Set up email first', Artisan::output());
        $this->assertSame(0, User::count());
    }

    public function test_when_the_email_fails_it_says_how_to_go_on(): void
    {
        // Nothing listens there.
        config(['mail.default' => 'smtp', 'mail.mailers.smtp.host' => '127.0.0.1', 'mail.mailers.smtp.port' => 1]);

        $this->assertSame(1, $this->withoutTerminal());
        $output = preg_replace('/\s+/', ' ', Artisan::output());

        $this->assertStringContainsString('Account made for me@example.com.', (string) $output);
        $this->assertStringContainsString('could not be sent', (string) $output);
        $this->assertSame(1, User::count());
    }

    public function test_it_changes_nothing_when_something_is_wrong(): void
    {
        User::factory()->create(['email' => 'taken@example.com']);

        $this->artisan('app:create-user', ['--name' => 'A', '--email' => 'TAKEN@example.com'])->expectsQuestion('Password', 'x')->assertFailed();
        $this->artisan('app:create-user', ['--name' => 'A', '--email' => 'nope'])->expectsQuestion('Password', 'x')->assertFailed();
        $this->artisan('app:create-user', ['--no-interaction' => true])->expectsOutputToContain('Run it with --name')->assertFailed();

        $this->assertSame(1, User::count());
    }
}
