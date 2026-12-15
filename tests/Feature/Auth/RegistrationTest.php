<?php

namespace Tests\Feature\Auth;

use App\Actions\Fortify\CreateNewUser;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Exceptions\HttpResponseException;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class RegistrationTest extends TestCase
{
    use RefreshDatabase;

    private const array FORM = [
        'name' => 'Test User',
        'email' => 'Test@Example.com',
        'password' => 'password',
        'password_confirmation' => 'password',
    ];

    public function test_the_first_person_can_sign_up(): void
    {
        $this->get('/login')->assertInertia(fn (Assert $page) => $page->where('canRegister', true));
        $this->get('/register')->assertOk();
        $this->post('/register', self::FORM)->assertSessionHasNoErrors()->assertRedirect('/');

        $this->assertAuthenticated();
        $this->assertSame('test@example.com', User::sole()->email);
    }

    public function test_after_that_sign_up_is_closed(): void
    {
        User::factory()->create();

        $this->get('/login')->assertInertia(fn (Assert $page) => $page->where('canRegister', false));
        $this->get('/register')->assertRedirect('/login')->assertSessionHas('status', 'Sign-up is closed here. Log in with your account.');
        $this->post('/register', self::FORM)->assertRedirect('/login')->assertSessionHas('status');

        $this->assertGuest();
        $this->assertSame(1, User::count());
    }

    public function test_it_can_be_kept_open(): void
    {
        config(['stint.registration_open' => true]);
        User::factory()->create();

        $this->get('/login')->assertInertia(fn (Assert $page) => $page->where('canRegister', true));
        $this->get('/register')->assertOk();
        $this->post('/register', self::FORM)->assertRedirect('/');
        $this->assertSame(2, User::count());
    }

    public function test_of_two_first_sign_ups_at_once_only_one_gets_in(): void
    {
        // Both were let through while nobody had an account; this one is second in line.
        User::factory()->create();

        try {
            app(CreateNewUser::class)->create(self::FORM);
            $this->fail('The second sign-up got in.');
        } catch (HttpResponseException $refused) {
            $this->assertSame(route('login'), $refused->getResponse()->headers->get('Location'));
        }

        $this->assertSame(1, User::count());
    }

    public function test_sign_ups_are_limited_per_address(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->post('/register', ['email' => 'x'])->assertSessionHasErrors(['name', 'email']);
        }

        $this->post('/register', self::FORM)->assertSessionHasErrors(['email' => 'Too many attempts. Try again in 60 min.']);
        $this->assertSame(0, User::count());

        $this->travel(61)->minutes();
        $this->post('/register', self::FORM)->assertSessionHasNoErrors();
    }
}
