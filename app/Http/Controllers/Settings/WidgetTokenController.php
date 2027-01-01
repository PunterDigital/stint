<?php

namespace App\Http\Controllers\Settings;

use App\Auth\SecurityLog;
use App\Http\Controllers\Controller;
use App\Http\Requests\Settings\StoreWidgetTokenRequest;
use App\Models\User;
use App\Stints\Moment;
use App\Stints\UserLock;
use Illuminate\Container\Attributes\CurrentUser;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Laravel\Sanctum\PersonalAccessToken;

class WidgetTokenController extends Controller
{
    private const int MAX_TOKENS = 10;

    public function index(Request $request, #[CurrentUser] User $user): Response
    {
        // Shown once. Flash data goes with this answer only and isn't kept in the browser's history.
        // It is flashed here, not in store(): a background request in between could use it up.
        $newToken = $request->session()->pull('new_widget_token');

        if (is_string($newToken)) {
            Inertia::flash('newToken', Crypt::decryptString($newToken));
        }

        return Inertia::render('settings/Widgets', [
            'tokens' => $user->tokens()->latest('id')->get()->map(fn (PersonalAccessToken $token): array => [
                'id' => $token->id,
                'name' => $token->name,
                'last_used_at' => $token->last_used_at === null ? null : Moment::iso($token->last_used_at),
                'created_at' => Moment::iso($token->created_at ?? now()),
            ])->values()->all(),
            'apiUrl' => url('/api'),
        ]);
    }

    public function store(StoreWidgetTokenRequest $request, #[CurrentUser] User $user): RedirectResponse
    {
        $token = UserLock::run($user, function () use ($request, $user): string {
            if ($user->tokens()->count() >= self::MAX_TOKENS) {
                throw ValidationException::withMessages([
                    'name' => 'You have '.self::MAX_TOKENS.' tokens, which is the most. Remove one first.',
                ]);
            }

            return $user->createToken($request->string('name')->toString(), ['widget'])->plainTextToken;
        });

        SecurityLog::write('widget token made', $user);

        // The database keeps only a hash of the token; sessions shouldn't hold it readable either.
        $request->session()->put('new_widget_token', Crypt::encryptString($token));

        return to_route('widgets.index');
    }

    public function destroy(#[CurrentUser] User $user, int $token): RedirectResponse
    {
        $user->tokens()->whereKey($token)->firstOrFail()->delete();
        SecurityLog::write('widget token removed', $user);

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Token removed. Widgets that use it stop working.']);

        return to_route('widgets.index');
    }
}
