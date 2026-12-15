<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Stint;
use App\Models\User;
use App\Stints\Duration;
use App\Stints\KnownTasks;
use App\Stints\Moment;
use App\Stints\NewStint;
use App\Stints\StatePresenter;
use App\Stints\TaskParser;
use App\Stints\Tracker;
use Illuminate\Container\Attributes\CurrentUser;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * For phone widgets, Shortcuts and scripts. Every answer has the same fields as /api/now, and a
 * `message` that can be shown or spoken as it is.
 */
class WidgetController extends Controller
{
    private const int MAX_TEXT = 500;

    public function __construct(
        private readonly Tracker $tracker,
        private readonly KnownTasks $knownTasks,
    ) {}

    public function start(Request $request, #[CurrentUser] User $user, TaskParser $parser): JsonResponse
    {
        /** @var list<string> $knownTags */
        $knownTags = $user->tags()->pluck('name')->all();
        $task = $parser->parse($this->text($request), $knownTags);

        if ($task->title === '') {
            return $this->answer($user, 'Say what you are starting, for example "Write report".', status: 422);
        }

        $saved = $this->tracker->start($user, new NewStint(
            title: Str::limit($task->title, 200, ''),
            tags: $task->tags,
            plannedMinutes: $task->plannedMinutes,
            source: 'api',
        ));

        return $this->started($user, $saved->stint, 201);
    }

    public function stop(#[CurrentUser] User $user): JsonResponse
    {
        $stopped = $this->tracker->stopRunning($user);

        return $stopped === null ? $this->answer($user, 'Nothing was running.') : $this->stopped($user, $stopped);
    }

    public function toggle(#[CurrentUser] User $user): JsonResponse
    {
        $saved = $this->tracker->toggle($user, 'api');

        return match (true) {
            $saved === null => $this->answer($user, 'Nothing to start again yet.'),
            $saved->stopped !== null => $this->stopped($user, $saved->stopped),
            default => $this->started($user, $saved->stint),
        };
    }

    public function now(#[CurrentUser] User $user): JsonResponse
    {
        $running = $user->stints()->with('tags')->whereNull('ended_at')->latest('started_at')->first();

        if ($running === null) {
            return $this->answer($user, 'Nothing is running.');
        }

        $typical = $this->knownTasks->typical($user, $running->title);

        return $this->answer(
            $user,
            "{$running->title}, ".Duration::text($this->elapsed($running)).' so far.'.$this->usually($typical),
            $running,
            $typical,
        );
    }

    private function started(User $user, Stint $stint, int $status = 200): JsonResponse
    {
        $typical = $this->knownTasks->typical($user, $stint->title);
        $box = $stint->planned_minutes === null ? '' : ', '.Duration::minutes($stint->planned_minutes).' planned';

        return $this->answer($user, "Started {$stint->title}{$box}.".$this->usually($typical), $stint, $typical, $status);
    }

    private function stopped(User $user, Stint $stint): JsonResponse
    {
        return $this->answer($user, "Stopped {$stint->title} after ".Duration::text($this->elapsed($stint)).'.');
    }

    private function answer(User $user, string $message, ?Stint $running = null, ?int $typical = null, int $status = 200): JsonResponse
    {
        return response()->json([
            'message' => $message,
            'running' => $running !== null,
            'title' => $running?->title,
            'tags' => $running === null ? [] : StatePresenter::stint($running)['tags'],
            'color' => $running === null ? null : StatePresenter::colorOf($running)->value,
            'started_at' => $running === null ? null : Moment::iso($running->started_at),
            'elapsed_seconds' => $running === null ? 0 : $this->elapsed($running),
            'planned_minutes' => $running?->planned_minutes,
            'typical_seconds' => $typical,
        ], $status);
    }

    private function elapsed(Stint $stint): int
    {
        return max(0, ($stint->ended_at ?? Moment::now())->getTimestamp() - $stint->started_at->getTimestamp());
    }

    private function usually(?int $typical): string
    {
        return $typical === null ? '' : ' Usually '.Duration::text($typical).'.';
    }

    /**
     * The line to parse: `text` from JSON, a form or the address, or else the whole body, since
     * an HTTP button app or `curl -d "Write report"` sends just the words.
     */
    private function text(Request $request): string
    {
        $text = $request->input('text');

        if ($text === null && ! $request->has('text')) {
            $body = trim($request->getContent());
            $json = json_decode($body);

            // A JSON body without `text` is a mistake, not a task called "{}".
            $text = is_string($json) ? $json : (is_array($json) || is_object($json) ? '' : $body);
        }

        return is_string($text) ? Str::limit(mb_scrub($text), self::MAX_TEXT, '') : '';
    }
}
