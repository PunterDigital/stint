<?php

namespace App\Providers;

use App\Auth\AccountMail;
use App\Auth\SecurityLog;
use App\Auth\UnusedTokens;
use Carbon\CarbonImmutable;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureDefaults();

        $this->configureRateLimiting();

        SecurityLog::listen();
        AccountMail::listen();

        // Also refused here, so the rule holds on a server where the daily clean-up doesn't run.
        Sanctum::authenticateAccessTokensUsing(
            fn (PersonalAccessToken $token, bool $valid): bool => $valid && ! UnusedTokens::includes($token),
        );
    }

    private function configureRateLimiting(): void
    {
        $account = fn (Request $request): string => 'user:'.($request->user()?->getAuthIdentifier() ?? $request->ip());

        // Runs after the token check, so there is always a token here. Asking what runs is free,
        // so a widget that refreshes itself all day keeps working.
        RateLimiter::for('widget', fn (Request $request): array => [
            Limit::perMinute(config()->integer('stint.limits.widget_per_minute'))
                ->by('widget-token:'.($request->user()?->currentAccessToken()->getKey() ?? $request->ip())),
            ...($request->isMethod('GET') ? [] : [
                Limit::perDay(config()->integer('stint.limits.widget_changes_per_day'))->by('day|'.$account($request)),
            ]),
        ]);

        RateLimiter::for('data', fn (Request $request): Limit => Limit::perMinute(config()->integer('stint.limits.data_per_minute'))->by($account($request)));
        RateLimiter::for('export', fn (Request $request): Limit => Limit::perMinute(config()->integer('stint.limits.exports_per_minute'))->by($account($request)));
    }

    /**
     * Configure default behaviors for production-ready applications.
     */
    protected function configureDefaults(): void
    {
        Date::use(CarbonImmutable::class);

        DB::prohibitDestructiveCommands(
            app()->isProduction(),
        );

        Password::defaults(fn (): ?Password => app()->isProduction()
            ? Password::min(12)
                ->mixedCase()
                ->letters()
                ->numbers()
                ->symbols()
                ->uncompromised()
            : null,
        );
    }
}
