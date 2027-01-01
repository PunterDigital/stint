<?php

namespace App\Http\Controllers\Stints;

use App\Http\Controllers\Controller;
use App\Http\Requests\Stints\HistoryRequest;
use App\Http\Requests\Stints\StartStintRequest;
use App\Http\Requests\Stints\StopStintRequest;
use App\Http\Requests\Stints\StoreStintRequest;
use App\Http\Requests\Stints\UpdateStintRequest;
use App\Models\Stint;
use App\Models\User;
use App\Stints\StatePresenter;
use App\Stints\Tracker;
use Illuminate\Container\Attributes\CurrentUser;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Str;

class StintController extends Controller
{
    private const int PAGE = 100;

    public function __construct(private readonly Tracker $tracker) {}

    public function index(HistoryRequest $request): JsonResponse
    {
        $stints = $request->filter()->stints($request->owner());
        $lastSeen = $request->lastSeen();

        if ($lastSeen !== null) {
            [$startedAt, $id] = $lastSeen;
            $stints->where(fn ($older) => $older
                ->where('started_at', '<', $startedAt)
                ->orWhere(fn ($same) => $same->where('started_at', $startedAt)->where('id', '<', $id)));
        }

        // One more than fits says whether there's another page.
        $found = $stints->latest('started_at')->latest('id')->limit(self::PAGE + 1)->get();
        $page = $found->take(self::PAGE);
        $last = $found->count() > self::PAGE ? $page->last() : null;

        return response()->json([
            'stints' => StatePresenter::stints($page),
            'next_cursor' => $last === null ? null : $last->started_at->getTimestamp().'_'.$last->id,
        ]);
    }

    public function store(StoreStintRequest $request): JsonResponse
    {
        $saved = $this->tracker->store($request->owner(), $request->stint());

        return response()->json([
            'stint' => StatePresenter::stint($saved->stint),
            ...$this->leftOut($saved->created ? $request->tagNames() : [], $saved->stint),
        ], $saved->created ? 201 : 200);
    }

    public function start(StartStintRequest $request): JsonResponse
    {
        $saved = $this->tracker->start($request->owner(), $request->stint());

        return response()->json([
            'stint' => StatePresenter::stint($saved->stint),
            'stopped' => $saved->stopped === null ? null : StatePresenter::stint($saved->stopped),
            ...$this->leftOut($saved->created ? $request->tagNames() : [], $saved->stint),
        ], $saved->created ? 201 : 200);
    }

    public function stop(StopStintRequest $request, string $stint): JsonResponse
    {
        $stopped = $this->tracker->stop($request->owner(), Str::lower($stint), $request->endedAt());

        return response()->json(['stint' => StatePresenter::stint($stopped)]);
    }

    public function update(UpdateStintRequest $request, string $stint): JsonResponse
    {
        $changes = $request->changes();
        $updated = $this->tracker->update($request->owner(), Str::lower($stint), $changes);

        return response()->json([
            'stint' => StatePresenter::stint($updated),
            ...$this->leftOut($changes['tags'] ?? [], $updated),
        ]);
    }

    public function destroy(#[CurrentUser] User $user, string $stint): Response
    {
        $this->tracker->delete($user, Str::lower($stint));

        return response()->noContent();
    }

    /**
     * The new tags that found no room (Tags::MAX_TAGS), so the app can say so.
     *
     * @param  list<string>  $asked
     * @return array{tags_left_out?: list<string>}
     */
    private function leftOut(array $asked, Stint $stint): array
    {
        $missing = array_values(array_diff($asked, $stint->tags->pluck('name')->all()));

        return $missing === [] ? [] : ['tags_left_out' => $missing];
    }
}
