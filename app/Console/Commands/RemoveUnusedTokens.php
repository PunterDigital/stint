<?php

namespace App\Console\Commands;

use App\Auth\SecurityLog;
use App\Auth\UnusedTokens;
use App\Models\User;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('app:remove-unused-tokens')]
#[Description('Remove widget tokens that were not used for six months')]
class RemoveUnusedTokens extends Command
{
    public function handle(): int
    {
        $removed = 0;

        foreach (UnusedTokens::query()->with('tokenable')->lazyById() as $token) {
            // Looked up again with the same rule: a widget may have used it a moment ago.
            if (UnusedTokens::query()->whereKey($token->getKey())->delete() === 0) {
                continue;
            }

            $owner = $token->tokenable;
            SecurityLog::write('unused widget token removed', $owner instanceof User ? $owner : null);
            $removed++;
        }

        $this->components->info("Removed: {$removed}.");

        return self::SUCCESS;
    }
}
