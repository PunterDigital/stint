<?php

namespace App\Auth;

use App\Models\User;
use Illuminate\Auth\Events\Failed;
use Illuminate\Auth\Events\Lockout;
use Illuminate\Auth\Events\Login;
use Illuminate\Auth\Events\Logout;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Auth\Events\Registered;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Laravel\Fortify\Events\RecoveryCodeReplaced;
use Laravel\Fortify\Events\RecoveryCodesGenerated;
use Laravel\Fortify\Events\TwoFactorAuthenticationChallenged;
use Laravel\Fortify\Events\TwoFactorAuthenticationConfirmed;
use Laravel\Fortify\Events\TwoFactorAuthenticationDisabled;
use Laravel\Fortify\Events\TwoFactorAuthenticationEnabled;
use Laravel\Fortify\Events\TwoFactorAuthenticationFailed;
use Laravel\Fortify\Events\ValidTwoFactorAuthenticationCodeProvided;
use Laravel\Passkeys\Events\PasskeyDeleted;
use Laravel\Passkeys\Events\PasskeyRegistered;
use Laravel\Passkeys\Events\PasskeyVerified;
use Throwable;

/**
 * Sign-ins and account changes, in storage/logs/security-<date>.log for 14 days. Each line has
 * the time, what happened, the account's id and the IP address. Nothing else of an event may
 * go in: some of them carry a code, and a failed sign-in carries what was typed.
 */
final class SecurityLog
{
    /** @var array<class-string, string> */
    private const array EVENTS = [
        Login::class => 'signed in',
        Failed::class => 'sign-in failed',
        Lockout::class => 'too many sign-in tries',
        Logout::class => 'signed out',
        Registered::class => 'account made',
        PasswordReset::class => 'password changed with an emailed link',
        TwoFactorAuthenticationChallenged::class => 'asked for a two-factor code',
        ValidTwoFactorAuthenticationCodeProvided::class => 'two-factor code accepted',
        TwoFactorAuthenticationFailed::class => 'two-factor code refused',
        TwoFactorAuthenticationEnabled::class => 'two-factor set-up started',
        TwoFactorAuthenticationConfirmed::class => 'two-factor turned on',
        TwoFactorAuthenticationDisabled::class => 'two-factor turned off',
        RecoveryCodesGenerated::class => 'new recovery codes made',
        RecoveryCodeReplaced::class => 'recovery code used',
        PasskeyRegistered::class => 'passkey added',
        PasskeyDeleted::class => 'passkey removed',
        PasskeyVerified::class => 'passkey accepted',
    ];

    public static function listen(): void
    {
        foreach (self::EVENTS as $event => $what) {
            Event::listen($event, function (object $happened) use ($what): void {
                $user = $happened->user ?? null;

                self::write($what, $user instanceof User ? $user : null);
            });
        }
    }

    public static function write(string $what, ?User $user): void
    {
        try {
            Log::channel('security')->info($what, [
                'user' => $user?->getKey(),
                'ip' => app()->runningInConsole() && ! app()->runningUnitTests() ? null : request()->ip(),
            ]);
        } catch (Throwable $e) {
            // A full disk must not keep anyone out, and then the report can't be written either.
            rescue(fn () => report($e), report: false);
        }
    }
}
