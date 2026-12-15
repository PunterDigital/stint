<?php

namespace App\Http\Controllers\Stints;

use App\Http\Controllers\Controller;
use Inertia\Inertia;
use Inertia\Response;

/** Both pages work from the shared `stint` prop and the JSON routes. */
class PageController extends Controller
{
    public function timer(): Response
    {
        return Inertia::render('Timer');
    }

    public function history(): Response
    {
        return Inertia::render('History');
    }
}
