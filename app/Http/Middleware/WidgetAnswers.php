<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Makes every widget answer fit to show or speak, refusals included, and sends only the
 * message when plain text was asked for. It has to wrap the token check and the rate limit:
 * bootstrap/app.php puts it ahead of both in the priority list.
 */
class WidgetAnswers
{
    /** @param  Closure(Request): (Response)  $next */
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (! $response instanceof JsonResponse) {
            return $response;
        }

        $message = match (true) {
            $response->getStatusCode() === 401 => 'This token does not work. Make a new one in Stint, under Settings, Widgets.',
            $response->getStatusCode() === 403 => 'This token is not for widgets. Make one in Stint, under Settings, Widgets.',
            $response->getStatusCode() === 429 => (int) $response->headers->get('Retry-After') > 60
                ? 'That was a lot for one day. Use Stint itself, or try again later.'
                : 'Too many requests. Wait a minute and try again.',
            $response->getStatusCode() >= 500 && ! config('app.debug') => 'Stint had a problem. Try again in a moment.',
            default => null,
        };

        if ($message !== null) {
            $response->setData(['message' => $message]);
        }

        if ($request->prefers(['application/json', 'text/plain']) !== 'text/plain') {
            return $response;
        }

        $data = $response->getData(true);

        return response(is_array($data) && is_string($data['message'] ?? null) ? $data['message'] : '', $response->getStatusCode())
            ->withHeaders(array_diff_key($response->headers->all(), ['content-type' => 1, 'content-length' => 1]))
            ->header('Content-Type', 'text/plain; charset=UTF-8');
    }
}
