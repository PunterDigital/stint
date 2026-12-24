<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Hash;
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

    public function test_without_a_terminal_it_makes_a_password_and_shows_it_once(): void
    {
        $this->assertSame(0, Artisan::call('app:create-user', ['--name' => 'Shay', '--email' => 'me@example.com', '--no-interaction' => true]));

        $lines = array_filter(array_map(trim(...), explode("\n", Artisan::output())));
        $this->assertTrue(Hash::check((string) end($lines), User::sole()->password));

        // The console drops a backslash before an angle bracket, so symbols could print wrong.
        $this->assertMatchesRegularExpression('/^[A-Za-z0-9]{24}$/', (string) end($lines));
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
