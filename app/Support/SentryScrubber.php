<?php

namespace App\Support;

use Illuminate\Database\QueryException;
use Sentry\Event;
use Sentry\EventHint;
use Sentry\Stacktrace;
use Throwable;

/**
 * Takes everything personal out of an error before it goes to Sentry: what was typed, task names,
 * addresses, cookies, query strings, function arguments and the values in a failed query. Set as
 * `before_send` in config/sentry.php. The kind of error, the place in the code, the page and the
 * browser stay.
 */
final class SentryScrubber
{
    private const array HEADERS = ['accept', 'content-type', 'host', 'user-agent', 'x-inertia', 'x-requested-with'];

    /** An error's own text can hold what was typed ("Could not parse 'Call Sam'"). */
    private const string HIDDEN = 'The text of this error is in the log on the server.';

    public static function scrub(Event $event, ?EventHint $hint = null): Event
    {
        $request = $event->getRequest();

        if ($request !== []) {
            $event->setRequest(array_filter([
                'method' => $request['method'] ?? null,
                'url' => isset($request['url']) ? self::url($request['url']) : null,
                'headers' => array_filter(
                    $request['headers'] ?? [],
                    fn (string|int $name): bool => in_array(strtolower((string) $name), self::HEADERS, true),
                    ARRAY_FILTER_USE_KEY,
                ),
            ]));
        }

        if ($event->getTransaction() !== null) {
            $event->setTransaction(self::url($event->getTransaction()));
        }

        $event->setUser(null);
        $event->setExtra([]);
        $event->setBreadcrumb([]);

        if ($event->getMessage() !== null) {
            $event->setMessage(self::HIDDEN);
        }

        $messages = self::queryMessages($hint?->exception);

        foreach ($event->getExceptions() as $exception) {
            $exception->setValue($messages[$exception->getValue()] ?? self::HIDDEN);
            self::dropArguments($exception->getStacktrace());
        }

        self::dropArguments($event->getStacktrace());

        return $event;
    }

    /** Without the query string, and without the token in a password reset link. */
    private static function url(string $url): string
    {
        return preg_replace('#/reset-password/[^/]+#', '/reset-password/{token}', explode('?', $url, 2)[0]) ?? '';
    }

    /**
     * A failed query's message holds the values that went into it. Maps each such message to one
     * with the `?` placeholders.
     *
     * @return array<string, string>
     */
    private static function queryMessages(?Throwable $exception): array
    {
        $messages = [];

        for (; $exception !== null; $exception = $exception->getPrevious()) {
            if ($exception instanceof QueryException) {
                $safe = sprintf('SQLSTATE[%s] (%s)', $exception->errorInfo[0] ?? $exception->getCode(), $exception->errorInfo[1] ?? '-');
                $messages[$exception->getMessage()] = "{$safe}, SQL: {$exception->getSql()}";
            }
        }

        return $messages;
    }

    /** Passwords and task names are function arguments too. */
    private static function dropArguments(?Stacktrace $stacktrace): void
    {
        foreach ($stacktrace?->getFrames() ?? [] as $frame) {
            $frame->setVars([]);
        }
    }
}
