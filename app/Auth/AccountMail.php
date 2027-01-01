<?php

namespace App\Auth;

use App\Models\User;
use App\Notifications\AccountNotice;
use Illuminate\Auth\Events\Failed;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\RateLimiter;
use Laravel\Fortify\Events\TwoFactorAuthenticationFailed;
use Throwable;

/**
 * Warns the owner of an account: a new password, a new address, or someone who keeps trying to
 * get in. The mail goes out after the page, so a mail server that doesn't answer never slows or
 * breaks one.
 */
final class AccountMail
{
    public const int FAILED_TRIES = 20;

    private const int HOUR = 3600;

    private const int DAY = 86400;

    private const string NOT_YOU = 'If this was not you, choose a new password right away: "Forgot password?" on the log-in page sends you a link. Then look at your passkeys and two-step login in Settings, Security.';

    public static function listen(): void
    {
        Event::listen(PasswordReset::class, function (PasswordReset $event): void {
            if ($event->user instanceof User) {
                self::passwordChanged($event->user);
            }
        });

        // A wrong password, and a wrong code after the right password.
        Event::listen([Failed::class, TwoFactorAuthenticationFailed::class], function (Failed|TwoFactorAuthenticationFailed $event): void {
            if ($event->user instanceof User) {
                self::signInFailed($event->user);
            }
        });
    }

    public static function passwordChanged(User $user): void
    {
        self::send($user->email, 'Your password was changed', 'This happened on '.self::now($user).'.', 'If this was you, there is nothing to do. '.self::NOT_YOU);
    }

    /** To the old address: whoever changed it can read the new one. */
    public static function addressChanged(User $user, string $oldAddress): void
    {
        self::send(
            $oldAddress,
            'Your email address was changed',
            'This happened on '.self::now($user).'. Your account no longer uses this address.',
            'If this was you, there is nothing to do. If it was not, "Forgot password?" no longer works with this address. If you are still signed in somewhere, change the address back in Settings, Account, and choose a new password.',
        );
    }

    /** One email a day at most, after this many failed tries in an hour. */
    private static function signInFailed(User $user): void
    {
        try {
            $tries = RateLimiter::hit('failed-sign-ins:'.$user->getKey(), self::HOUR);

            if ($tries >= self::FAILED_TRIES && Cache::add('failed-sign-ins-mailed:'.$user->getKey(), true, self::DAY)) {
                self::send(
                    $user->email,
                    self::FAILED_TRIES.' failed sign-ins',
                    'Someone tried to sign in to your account '.self::FAILED_TRIES.' times within an hour and failed. The last time was on '.self::now($user).'.',
                    'They did not get in with these tries. If it was not you, make sure your password is long and used nowhere else, and turn on two-step login in Settings, Security. You get this email once a day at most.',
                );
            }
        } catch (Throwable $e) {
            // Counting must not keep anyone out.
            rescue(fn () => report($e), report: false);
        }
    }

    private static function send(string $address, string $subject, string $what, string $next): void
    {
        defer(fn () => Notification::route('mail', $address)->notify(new AccountNotice($subject, $what, $next)))->always();
    }

    private static function now(User $user): string
    {
        return now($user->timezone)->format('j F Y, H:i');
    }
}
