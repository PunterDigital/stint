<?php

namespace App\Http\Controllers\Stints;

use App\Http\Controllers\Controller;
use App\Http\Requests\Stints\TimezoneRequest;
use App\Models\User;
use Illuminate\Container\Attributes\CurrentUser;
use Illuminate\Http\Response;

class TimezoneController extends Controller
{
    public function __invoke(TimezoneRequest $request, #[CurrentUser] User $user): Response
    {
        $user->update(['timezone' => $request->string('timezone')->toString()]);

        return response()->noContent();
    }
}
