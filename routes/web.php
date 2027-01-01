<?php

use App\Http\Controllers\Stints\ExportController;
use App\Http\Controllers\Stints\PageController;
use App\Http\Controllers\Stints\StateController;
use App\Http\Controllers\Stints\StintController;
use App\Http\Controllers\Stints\TagController;
use App\Http\Controllers\Stints\TimezoneController;
use App\Http\Controllers\VersionController;
use Illuminate\Support\Facades\Route;

// What's deployed. Outside the web group: no session, no cookies.
Route::get('version', VersionController::class)->withoutMiddleware('web')->name('version');

Route::middleware('auth')->group(function () {
    Route::get('/', [PageController::class, 'timer'])->name('home');
    Route::get('history', [PageController::class, 'history'])->name('history.index');
    Route::get('history/export', ExportController::class)->middleware('throttle:export')->name('history.export');

    // JSON for the app itself (docs/SPEC.md). The widget API is in routes/api.php.
    Route::prefix('data')->middleware('throttle:data')->name('data.')->group(function () {
        Route::get('state', StateController::class)->name('state');
        Route::get('stints', [StintController::class, 'index'])->name('stints.index');
        Route::post('stints', [StintController::class, 'store'])->name('stints.store');
        Route::post('stints/start', [StintController::class, 'start'])->name('stints.start');
        Route::post('stints/{stint}/stop', [StintController::class, 'stop'])->whereUuid('stint')->name('stints.stop');
        Route::patch('stints/{stint}', [StintController::class, 'update'])->whereUuid('stint')->name('stints.update');
        Route::delete('stints/{stint}', [StintController::class, 'destroy'])->whereUuid('stint')->name('stints.destroy');
        Route::patch('tags/{tag}', [TagController::class, 'update'])->whereNumber('tag')->name('tags.update');
        Route::delete('tags/{tag}', [TagController::class, 'destroy'])->whereNumber('tag')->name('tags.destroy');
        Route::put('timezone', TimezoneController::class)->name('timezone');
    });
});

require __DIR__.'/settings.php';
