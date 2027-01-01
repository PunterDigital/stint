<?php

namespace App\Http\Responses;

use Inertia\Inertia;
use Laravel\Fortify\Http\Responses\LogoutResponse as FortifyLogoutResponse;

/** The next page starts a new browser history. */
class LogoutResponse extends FortifyLogoutResponse
{
    public function toResponse($request)
    {
        Inertia::clearHistory();

        return parent::toResponse($request);
    }
}
