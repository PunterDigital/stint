<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Console\Scheduling\Event;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use RuntimeException;
use Tests\TestCase;

class CredentialsTest extends TestCase
{
    use RefreshDatabase;

    private function user(): User
    {
        $user = User::factory()->create(['email' => 'me@example.com']);
        $user->createToken('Phone', ['widget']);

        return $user;
    }

    /** The database stops working at the first statement that starts like this. */
    private function failAt(string $statement): void
    {
        DB::beforeExecuting(function (string $sql) use ($statement): void {
            if (str_starts_with(str_replace(['"', '`'], '', $sql), $statement)) {
                throw new RuntimeException('The database went away.');
            }
        });
    }

    public function test_a_password_change_is_all_or_nothing(): void
    {
        $user = $this->user();
        $this->failAt('delete from personal_access_tokens');

        $this->actingAs($user)->put('/settings/password', [
            'current_password' => 'password', 'password' => 'new-password', 'password_confirmation' => 'new-password',
        ])->assertServerError();

        $this->assertTrue(Hash::check('password', $user->fresh()->password));
        $this->assertSame(1, $user->tokens()->count());
    }

    public function test_a_password_reset_is_all_or_nothing(): void
    {
        $user = $this->user();
        $token = Password::createToken($user);
        $this->failAt('delete from personal_access_tokens');

        $this->post('/reset-password', [
            'token' => $token, 'email' => $user->email, 'password' => 'new-password', 'password_confirmation' => 'new-password',
        ])->assertServerError();

        $this->assertTrue(Hash::check('password', $user->fresh()->password));
        $this->assertTrue(Password::tokenExists($user, $token));
    }

    public function test_a_password_reset_removes_the_widget_tokens(): void
    {
        $user = $this->user();

        $this->post('/reset-password', [
            'token' => Password::createToken($user), 'email' => $user->email, 'password' => 'new-password', 'password_confirmation' => 'new-password',
        ])->assertSessionHasNoErrors();

        $this->assertTrue(Hash::check('new-password', $user->fresh()->password));
        $this->assertSame(0, $user->tokens()->count());
    }

    public function test_deleting_an_account_is_all_or_nothing(): void
    {
        $user = $this->user();
        $this->failAt('delete from users');

        $this->actingAs($user)->delete('/settings/profile', ['password' => 'password'])->assertServerError();

        $this->assertModelExists($user);
        $this->assertSame(1, $user->tokens()->count());
    }

    public function test_sessions_and_reset_links_go_with_the_account(): void
    {
        config(['session.driver' => 'database']);
        $user = $this->user();
        $other = User::factory()->create();
        Password::createToken($user);
        Password::createToken($other);

        foreach ([$user, $other] as $person) {
            DB::table('sessions')->insert(['id' => "phone-{$person->id}", 'user_id' => $person->id, 'payload' => '', 'last_activity' => time()]);
        }

        $this->actingAs($user)->delete('/settings/profile', ['password' => 'password'])->assertRedirect('/');

        $this->assertModelMissing($user);
        $this->assertSame(["phone-{$other->id}"], DB::table('sessions')->whereNotNull('user_id')->pluck('id')->all());
        $this->assertSame([$other->email], DB::table('password_reset_tokens')->pluck('email')->all());
    }

    public function test_a_new_address_ends_the_reset_link_of_the_old_one(): void
    {
        $user = $this->user();
        Password::createToken($user);

        $this->actingAs($user)->patch('/settings/profile', ['name' => 'New name', 'email' => 'me@example.com'])->assertSessionHasNoErrors();
        $this->assertSame(1, DB::table('password_reset_tokens')->count());

        $this->patch('/settings/profile', ['name' => 'New name', 'email' => 'new@example.com', 'current_password' => 'password'])->assertSessionHasNoErrors();
        $this->assertSame(0, DB::table('password_reset_tokens')->count());
    }

    public function test_old_reset_links_are_cleared_every_day(): void
    {
        $daily = array_filter(
            $this->app->make(Schedule::class)->events(),
            fn (Event $event): bool => str_contains((string) $event->command, 'auth:clear-resets') && $event->expression === '0 0 * * *',
        );

        $this->assertCount(1, $daily);
    }
}
