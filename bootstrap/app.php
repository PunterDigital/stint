<?php

use App\Http\Middleware\HandleAppearance;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\RefuseClosedRegistration;
use App\Http\Middleware\SecurityHeaders;
use App\Http\Middleware\ThrottleAccountRequests;
use App\Http\Middleware\VisitorAddressFromCloudflare;
use App\Http\Middleware\WidgetAnswers;
use App\Http\TrustedHosts;
use Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\AuthenticateSession;
use Sentry\Laravel\Integration;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->trustHosts(at: TrustedHosts::patterns(...), subdomains: false);

        // Cloudflare's ranges are in config/trustedproxy.php: $request->ip() is the visitor,
        // not a Cloudflare edge, for every per-IP limit.
        // The address is the one Cloudflare names itself, so this runs before TrustProxies.
        $middleware->prepend(VisitorAddressFromCloudflare::class);
        $middleware->trustProxies(headers: Request::HEADER_X_FORWARDED_FOR | Request::HEADER_X_FORWARDED_PROTO);

        $middleware->append(SecurityHeaders::class);

        // Laravel sorts the token check and the rate limit to the front. This one has to be
        // outside both to word their refusals.
        $middleware->prependToPriorityList(before: AuthenticatesRequests::class, prepend: WidgetAnswers::class);

        $middleware->encryptCookies(except: ['appearance']);

        $middleware->web(append: [
            // A password change or reset signs out every other session of that account.
            AuthenticateSession::class,
            RefuseClosedRegistration::class,
            ThrottleAccountRequests::class,
            HandleAppearance::class,
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // Nothing is sent without SENTRY_LARAVEL_DSN.
        Integration::handles($exceptions);

        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*', 'data/*') || $request->expectsJson(),
        );
    })->create();
