<?php

use App\Auth\CurrentPasswordLimit;
use App\Http\Controllers\Settings\ProfileController;
use App\Http\Controllers\Settings\SecurityController;
use App\Http\Controllers\Settings\WidgetTokenController;
use Illuminate\Auth\Middleware\RequirePassword;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth'])->group(function () {
    Route::redirect('settings', '/settings/profile');

    Route::get('settings/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('settings/profile', [ProfileController::class, 'update'])
        ->middleware('throttle:'.CurrentPasswordLimit::NAME)
        ->name('profile.update');
});

Route::middleware(['auth'])->group(function () {
    Route::delete('settings/profile', [ProfileController::class, 'destroy'])
        ->middleware('throttle:'.CurrentPasswordLimit::NAME)
        ->name('profile.destroy');

    Route::get('settings/security', [SecurityController::class, 'edit'])
        ->middleware(RequirePassword::class)
        ->name('security.edit');

    Route::put('settings/password', [SecurityController::class, 'update'])
        ->middleware('throttle:'.CurrentPasswordLimit::NAME)
        ->name('user-password.update');

    Route::get('settings/widgets', [WidgetTokenController::class, 'index'])->middleware(RequirePassword::class)->name('widgets.index');
    Route::post('settings/widgets', [WidgetTokenController::class, 'store'])->middleware([RequirePassword::class, 'throttle:10,1'])->name('widgets.store');
    Route::delete('settings/widgets/{token}', [WidgetTokenController::class, 'destroy'])->whereNumber('token')->name('widgets.destroy');

    // The tags come with every page (the shared `stint` prop); changes go to /data/tags.
    Route::inertia('settings/tags', 'settings/Tags')->name('tags.index');

    Route::inertia('settings/appearance', 'settings/Appearance')->name('appearance.edit');
});

Route::get('.well-known/passkey-endpoints', function () {
    return response()->json([
        'enroll' => route('security.edit'),
        'manage' => route('security.edit'),
    ]);
})->name('well-known.passkeys');
