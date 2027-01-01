<?php

namespace App\Auth;

final class TooManyAttempts
{
    public static function message(int $seconds): string
    {
        return 'Too many attempts. Try again in '.max(1, (int) ceil($seconds / 60)).' min.';
    }
}
