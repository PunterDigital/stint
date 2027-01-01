<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Password as PasswordBroker;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;
use Throwable;

use function Laravel\Prompts\password;
use function Laravel\Prompts\text;

/**
 * Makes an account while sign-up is closed. Where nothing can be asked (Forge's Commands
 * panel), pass --name and --email: the person gets an email to choose a password.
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

        if (! $canAsk && ! $this->mailLeaves()) {
            $this->components->error('The email to choose a password would not be sent: MAIL_MAILER only writes to a log. Set up email first.');

            return self::FAILURE;
        }

        $input = [
            'name' => trim($name),
            'email' => Str::lower(trim($email)),
            'password' => $canAsk ? password(label: 'Password', required: true) : Str::random(64),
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

        return $canAsk || $this->sendLink($input['email']) ? self::SUCCESS : self::FAILURE;
    }

    /** Says only whether it was sent: no password and no link in the output. */
    private function sendLink(string $email): bool
    {
        try {
            $sent = PasswordBroker::sendResetLink(['email' => $email]) === PasswordBroker::ResetLinkSent;
        } catch (Throwable $e) {
            report($e);
            $sent = false;
        }

        if ($sent) {
            $this->components->info('They got an email with a link to choose a password. It works for an hour.');
        } else {
            $this->components->error('The email to choose a password could not be sent. Fix the email settings, then use "Forgot password?" on the log-in page.');
        }

        return $sent;
    }

    private function mailLeaves(): bool
    {
        $transport = config('mail.mailers.'.config()->string('mail.default').'.transport');

        return ! in_array($transport, ['log', 'array', null], true);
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
