<?php

return [

    // Where the app lives, next to the address in APP_URL (App\Http\TrustedHosts).
    'hosts' => ['stint.shaypunter.co.uk'],

    // Sign-up is open while nobody has an account, so the owner can make theirs. After that it
    // closes by itself; REGISTRATION_OPEN=true keeps it open for everyone.
    'registration_open' => (bool) env('REGISTRATION_OPEN', false),

    // Raise them for browser tests, where every request has the same address and account.
    'limits' => [
        // Per IP address.
        'sign_ups_per_hour' => (int) (env('SIGN_UPS_PER_HOUR') ?: 5),
        'password_resets_per_minute' => (int) (env('PASSWORD_RESETS_PER_MINUTE') ?: 3),
        'new_passwords_per_minute' => (int) (env('NEW_PASSWORDS_PER_MINUTE') ?: 5),

        // Per account. Changes made offline come in one burst, and the app sends the rest later.
        'data_per_minute' => (int) (env('DATA_PER_MINUTE') ?: 300),
        'exports_per_minute' => 10,
        'widget_changes_per_day' => 1000,
        // Per widget token.
        'widget_per_minute' => 60,
    ],

];
