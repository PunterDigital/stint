<?php

use App\Http\Controllers\Api\WidgetController;
use App\Http\Middleware\WidgetAnswers;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Http\Middleware\CheckAbilities;

// For phone widgets, Shortcuts and scripts: a Bearer token from Settings > Widgets.
Route::middleware([WidgetAnswers::class, 'auth:sanctum', 'throttle:widget', CheckAbilities::class.':widget'])->name('widget.')->group(function () {
    Route::post('start', [WidgetController::class, 'start'])->name('start');
    Route::post('stop', [WidgetController::class, 'stop'])->name('stop');
    Route::post('toggle', [WidgetController::class, 'toggle'])->name('toggle');
    Route::get('now', [WidgetController::class, 'now'])->name('now');
});
