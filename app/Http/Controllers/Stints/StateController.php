<?php

namespace App\Http\Controllers\Stints;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Stints\StatePresenter;
use Illuminate\Container\Attributes\CurrentUser;
use Illuminate\Http\JsonResponse;

class StateController extends Controller
{
    public function __invoke(#[CurrentUser] User $user, StatePresenter $presenter): JsonResponse
    {
        return response()->json($presenter->state($user));
    }
}
