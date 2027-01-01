<?php

namespace App\Auth;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** One count per account for every form that asks for the current password. */
final class CurrentPasswordLimit
{
    public const string NAME = 'current-password';

    private const int PER_MINUTE = 6;

    public static function for(Request $request): Limit
    {
        $field = $request->routeIs('profile.destroy', 'password.confirm.store') ? 'password' : 'current_password';

        // A new name alone needs no password.
        if ($request->routeIs('profile.update') && ! $request->has($field)) {
            return Limit::none();
        }

        return Limit::perMinute(self::PER_MINUTE)
            ->by('user:'.$request->user()?->getAuthIdentifier())
            ->response(fn (Request $request, array $headers) => throw ValidationException::withMessages([
                $field => TooManyAttempts::message((int) ($headers['Retry-After'] ?? 60)),
            ]));
    }
}
