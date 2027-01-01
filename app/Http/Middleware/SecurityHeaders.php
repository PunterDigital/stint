<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Vite;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Security headers on every response, sent by the app:
 * Forge's nginx adds X-Frame-Options and nosniff to 2xx/3xx responses only, and no HSTS.
 * Global middleware, so error pages and the routes outside the web group (/version, the
 * widget API) get them too.
 *
 * - frame-ancestors 'none': nothing frames this app, its own pages included. No
 *   X-Frame-Options here: nginx already sends SAMEORIGIN and frame-ancestors wins over it.
 * - Scripts: report-only for now (#7419). The browser writes what it would refuse in its console
 *   and refuses nothing. The layout's inline script and Vite's tags carry the nonce.
 * - no-store on signed-in answers: the Back button must not show an old page. Its old clock would
 *   back-date the next start, and after logging out it would still show the history.
 * - microphone=(self): dictation uses this page's microphone. With () the browser refuses it.
 */
class SecurityHeaders
{
    public const CONTENT_SECURITY_POLICY = "base-uri 'self'; object-src 'none'; frame-ancestors 'none'";

    public const SCRIPT_POLICY = "script-src 'self' 'nonce-%s'; connect-src 'self'; form-action 'self'";

    public const PERMISSIONS_POLICY = 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()';

    /**
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        // Before the page is made: Vite puts it on its tags.
        $nonce = Str::random(40);
        Vite::useCspNonce($nonce);

        $response = $next($request);

        // A year, no includeSubDomains and no preload yet. Browsers ignore it on
        // plain-http responses, so local dev is unaffected.
        $response->headers->set('Strict-Transport-Security', 'max-age=31536000');
        $response->headers->set('Content-Security-Policy', self::CONTENT_SECURITY_POLICY);
        $response->headers->set('Content-Security-Policy-Report-Only', sprintf(self::SCRIPT_POLICY, $nonce));
        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('Permissions-Policy', self::PERMISSIONS_POLICY);
        $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');

        if ($request->user() !== null) {
            $response->headers->set('Cache-Control', 'no-store, private');
        }

        return $response;
    }
}
