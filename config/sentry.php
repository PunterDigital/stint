<?php

use App\Support\SentryScrubber;

/*
 * Server errors only, and only with an address in SENTRY_LARAVEL_DSN: without one nothing is
 * sent. No traces, no logs and no list of what happened before the error.
 */
return [

    'dsn' => env('SENTRY_LARAVEL_DSN') ?: null,

    'environment' => env('APP_ENV', 'production'),

    'traces_sample_rate' => null,
    'profiles_sample_rate' => null,
    'enable_logs' => false,
    'enable_metrics' => false,

    'send_default_pii' => false,
    'max_request_body_size' => 'none',
    'max_breadcrumbs' => 0,
    'before_send' => [SentryScrubber::class, 'scrub'],

    'breadcrumbs' => [
        'logs' => false,
        'cache' => false,
        'livewire' => false,
        'sql_queries' => false,
        'sql_bindings' => false,
        'queue_info' => false,
        'command_info' => false,
        'http_client_requests' => false,
        'notifications' => false,
    ],

];
