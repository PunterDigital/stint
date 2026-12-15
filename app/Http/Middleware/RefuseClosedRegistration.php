<?php

namespace App\Http\Middleware;

use App\Auth\Registration;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RefuseClosedRegistration
{
    /** @param  Closure(Request): (Response)  $next */
    public function handle(Request $request, Closure $next): Response
    {
        return $request->routeIs('register', 'register.store') && ! Registration::isOpen()
            ? Registration::refuse()
            : $next($request);
    }
}
