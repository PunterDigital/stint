<?php

namespace App\Auth;

/**
 * The origins allowed to finish a passkey (WebAuthn) ceremony.
 *
 * The browser reports the page's origin (`https://panel.punterdigital.com`),
 * and web-auth/webauthn-lib compares scheme, host and port exactly. APP_URL
 * can still say `http://` on a TLS site (Forge's default), so the https
 * origin of APP_URL's host is allowed next to APP_URL itself. Nothing else:
 * other hosts and subdomains stay refused.
 *
 * `PASSKEYS_ALLOWED_ORIGINS` (comma-separated) replaces the list when set.
 */
final class PasskeyOrigins
{
    /**
     * @return list<string>
     */
    public static function for(string $appUrl, ?string $override = null): array
    {
        $listed = array_values(array_filter(
            array_map('trim', explode(',', (string) $override)),
            fn (string $origin): bool => $origin !== '',
        ));

        if ($listed !== []) {
            return $listed;
        }

        $origins = [rtrim($appUrl, '/')];
        $host = parse_url($appUrl, PHP_URL_HOST);

        if (is_string($host) && $host !== '') {
            $origins[] = 'https://'.$host;
        }

        return array_values(array_unique($origins));
    }
}
