<?php

namespace App\Http\Middleware;

use App\Auth\TooManyAttempts;
use App\Support\ClientNetwork;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

/**
 * Fortify's sign-up, "forgot password" and "new password" routes have no limiter of their
 * own. Limits are per IP (config/stint.php); going over shows the form's email error instead of a
 * bare 429 page.
 */
class ThrottleAccountRequests
{
    /** @param  Closure(Request): (Response)  $next */
    public function handle(Request $request, Closure $next): Response
    {
        // Fortify hands these on as they came, and a list (email[]=x) is a 500 further down.
        if ($request->routeIs('login.store', 'password.update', 'password.email', 'register.store')) {
            foreach (['email', 'password', 'token'] as $field) {
                if (is_array($request->input($field))) {
                    throw ValidationException::withMessages([$field => 'That is not text.']);
                }
            }
        }

        [$max, $seconds] = match (true) {
            $request->routeIs('register.store') => [config()->integer('stint.limits.sign_ups_per_hour'), 3600],
            $request->routeIs('password.email') => [config()->integer('stint.limits.password_resets_per_minute'), 60],
            $request->routeIs('password.update') => [config()->integer('stint.limits.new_passwords_per_minute'), 60],
            default => [null, 0],
        };

        if ($max === null) {
            return $next($request);
        }

        $key = 'account|'.$request->route()?->getName().'|'.ClientNetwork::of($request->ip());

        if (RateLimiter::tooManyAttempts($key, $max)) {
            throw ValidationException::withMessages(['email' => TooManyAttempts::message(RateLimiter::availableIn($key))]);
        }

        RateLimiter::hit($key, $seconds);

        return $next($request);
    }
}
