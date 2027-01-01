<?php

namespace App\Auth;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Laravel\Sanctum\PersonalAccessToken;

/** A widget token ends after six months without use. One never used counts from when it was made. */
final class UnusedTokens
{
    private const int MONTHS = 6;

    public static function includes(PersonalAccessToken $token): bool
    {
        $lastSeen = $token->last_used_at ?? $token->created_at;

        return $lastSeen !== null && $lastSeen->isBefore(self::limit());
    }

    /** @return Builder<PersonalAccessToken> */
    public static function query(): Builder
    {
        return PersonalAccessToken::query()->where(fn (Builder $token) => $token
            ->where('last_used_at', '<', self::limit())
            ->orWhere(fn (Builder $never) => $never->whereNull('last_used_at')->where('created_at', '<', self::limit())));
    }

    private static function limit(): CarbonImmutable
    {
        return CarbonImmutable::now()->subMonthsNoOverflow(self::MONTHS);
    }
}
