<?php

namespace App\Http\Controllers\Stints;

use App\Http\Controllers\Controller;
use App\Http\Requests\Stints\UpdateTagRequest;
use App\Models\User;
use App\Stints\StatePresenter;
use App\Stints\Tags;
use Illuminate\Container\Attributes\CurrentUser;
use Illuminate\Http\JsonResponse;

class TagController extends Controller
{
    public function __construct(
        private readonly Tags $tags,
        private readonly StatePresenter $presenter,
    ) {}

    public function update(UpdateTagRequest $request, int $tag): JsonResponse
    {
        $this->tags->update($request->owner(), $tag, $request->tagName(), $request->color());

        return response()->json(['tags' => $this->presenter->tags($request->owner())]);
    }

    public function destroy(#[CurrentUser] User $user, int $tag): JsonResponse
    {
        $this->tags->delete($user, $tag);

        return response()->json(['tags' => $this->presenter->tags($user)]);
    }
}
