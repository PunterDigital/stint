<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;

use function Laravel\Prompts\password;
use function Laravel\Prompts\text;

/**
 * Makes an account while sign-up is closed. Where nothing can be asked (Forge's Commands
 * panel), pass --name and --email: a strong password is made and printed once.
 */
#[Signature('app:create-user {--name= : What to call the person} {--email= : Email address}')]
#[Description('Create an account (asks for the password)')]
class CreateUser extends Command
{
    public function handle(): int
    {
        $name = $this->option('name') ?? $this->prompt('Name');
        $email = $this->option('email') ?? $this->prompt('Email address');

        if ($name === null || $email === null) {
            $this->components->error('Nothing can be asked here. Run it with --name="Your Name" --email=you@example.com');

            return self::FAILURE;
        }

        $canAsk = $this->canAsk();
        $input = [
            'name' => trim($name),
            'email' => Str::lower(trim($email)),
            'password' => $canAsk ? password(label: 'Password', required: true) : Str::password(24, symbols: false),
        ];

        $validator = Validator::make($input, [
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', 'unique:users'],
            'password' => ['required', 'string', ...($canAsk ? [Password::defaults()] : [])],
        ]);

        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $error) {
                $this->components->error($error);
            }

            return self::FAILURE;
        }

        User::query()->create($input);

        $this->components->info("Account made for {$input['email']}.");

        if (! $canAsk) {
            $this->components->warn('Password, shown once. Change it under Settings, Security:');
            $this->line($input['password']);
        }

        return self::SUCCESS;
    }

    private function prompt(string $label): ?string
    {
        return $this->canAsk() ? text(label: $label, required: true) : null;
    }

    /** Laravel Prompts fails with a bare "Required." when there is no terminal. */
    private function canAsk(): bool
    {
        return $this->input->isInteractive()
            && ($this->laravel->runningUnitTests() || (defined('STDIN') && stream_isatty(STDIN)));
    }
}
