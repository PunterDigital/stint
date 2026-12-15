<?php

namespace App\Stints;

use App\Models\User;
use Closure;
use Illuminate\Support\Facades\DB;

final class UserLock
{
    /**
     * Runs $work in a transaction that holds the user's row, so two devices take turns.
     *
     * The lock has to be the transaction's first query: on MySQL (repeatable read) the first
     * plain read fixes what the rest of the transaction sees, and it must see what the other
     * device just wrote.
     *
     * @template T
     *
     * @param  Closure(): T  $work
     * @return T
     */
    public static function run(User $user, Closure $work): mixed
    {
        return DB::transaction(function () use ($user, $work) {
            User::query()->whereKey($user->id)->lockForUpdate()->value('id');

            return $work();
        }, attempts: 3);
    }
}
