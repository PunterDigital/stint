<?php

namespace App\Auth;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;

/** Changes to an account that only make sense together: all of it happens, or nothing. */
final class Credentials
{
    /** A new password also removes the widget tokens. */
    public static function changePassword(User $user, #[\SensitiveParameter] string $password): void
    {
        DB::transaction(function () use ($user, $password): void {
            $user->forceFill(['password' => $password])->save();
            $user->tokens()->delete();
        });
    }

    /**
     * Saves a name and address already filled in. A reset link sent to the old address stops
     * working with the change.
     */
    public static function saveProfile(User $user): void
    {
        DB::transaction(function () use ($user): void {
            if ($user->isDirty('email')) {
                $user->email_verified_at = null;
                DB::table('password_reset_tokens')->where('email', $user->getOriginal('email'))->delete();
            }

            $user->save();
        });
    }

    /** What hangs on the account by name only goes too; the database takes care of the rest. */
    public static function delete(User $user): void
    {
        DB::transaction(function () use ($user): void {
            $user->tokens()->delete();
            Password::deleteToken($user);

            if (config('session.driver') === 'database') {
                DB::connection(config('session.connection'))->table(config()->string('session.table'))
                    ->where('user_id', $user->getKey())->delete();
            }

            $user->delete();
        });
    }
}
