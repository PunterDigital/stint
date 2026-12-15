<?php

namespace App\Auth;

use App\Models\User;
use Illuminate\Http\RedirectResponse;

/** One person owns this app: the first to sign up. After that sign-up is closed (config/stint.php). */
final class Registration
{
    public static function isOpen(): bool
    {
        return config('stint.registration_open') === true || User::query()->doesntExist();
    }

    public static function refuse(): RedirectResponse
    {
        return to_route('login')->with('status', 'Sign-up is closed here. Log in with your account.');
    }
}
