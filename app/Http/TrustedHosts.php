<?php

namespace App\Http;

/** The addresses this app answers on. */
final class TrustedHosts
{
    /**
     * Patterns for the trustHosts middleware. The live address comes from config/stint.php, so a
     * mistake in the server's APP_URL doesn't take the site down.
     *
     * @return list<string>
     */
    public static function patterns(): array
    {
        $hosts = [
            ...config()->array('stint.hosts'),
            parse_url(config()->string('app.url'), PHP_URL_HOST),
            'localhost',
            '127.0.0.1',
        ];

        return array_values(array_unique(array_map(
            fn (string $host): string => '^'.preg_quote($host).'$',
            array_filter($hosts, fn (mixed $host): bool => is_string($host) && $host !== ''),
        )));
    }
}
