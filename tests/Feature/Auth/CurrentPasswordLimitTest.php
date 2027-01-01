<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class CurrentPasswordLimitTest extends TestCase
{
    use RefreshDatabase;

    private const string TOO_MANY = 'Too many attempts. Try again in 1 min.';

    /** @param  array<string, string>  $with */
    #[TestWith(['patch', '/settings/profile', 'current_password', ['name' => 'A', 'email' => 'new@example.com']])]
    #[TestWith(['delete', '/settings/profile', 'password', []])]
    #[TestWith(['put', '/settings/password', 'current_password', ['password' => 'new-password', 'password_confirmation' => 'new-password']])]
    #[TestWith(['post', '/user/confirm-password', 'password', []])]
    public function test_every_form_shares_the_count(string $method, string $path, string $field, array $with): void
    {
        $user = User::factory()->create();
        $this->actingAs($user);

        for ($i = 0; $i < 3; $i++) {
            $this->post('/user/confirm-password', ['password' => 'wrong'])->assertSessionHasErrors('password');
            $this->put('/settings/password', ['current_password' => 'wrong'])->assertSessionHasErrors('current_password');
        }

        // Even the right password has to wait now, and the form itself says so.
        $this->from('/settings/profile')->{$method}($path, [$field => 'password', ...$with])
            ->assertRedirect('/settings/profile')
            ->assertSessionHasErrors([$field => self::TOO_MANY]);
        $this->assertModelExists($user);

        // Someone else isn't held up by it.
        $this->actingAs(User::factory()->create())->post('/user/confirm-password', ['password' => 'password'])->assertSessionHasNoErrors();

        $this->travel(61)->seconds();
        $this->actingAs($user)->{$method}($path, [$field => 'password', ...$with])->assertSessionHasNoErrors();
    }

    public function test_a_new_name_needs_no_password_and_does_not_count(): void
    {
        $user = User::factory()->create();

        for ($i = 0; $i < 8; $i++) {
            $this->actingAs($user)->patch('/settings/profile', ['name' => "Name $i", 'email' => $user->email])->assertSessionHasNoErrors();
        }

        $this->post('/user/confirm-password', ['password' => 'password'])->assertSessionHasNoErrors();
    }
}
