<?php

namespace App\Http\Responses;

use Illuminate\Contracts\Auth\PasswordBroker;
use Laravel\Fortify\Http\Responses\FailedPasswordResetResponse;

/** One answer for every link that doesn't work, whatever the reason. */
class NeutralPasswordResetResponse extends FailedPasswordResetResponse
{
    public function __construct(string $status)
    {
        parent::__construct($status === PasswordBroker::INVALID_USER ? PasswordBroker::INVALID_TOKEN : $status);
    }
}
