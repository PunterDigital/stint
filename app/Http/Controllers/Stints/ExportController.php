<?php

namespace App\Http\Controllers\Stints;

use App\Auth\SecurityLog;
use App\Http\Controllers\Controller;
use App\Http\Requests\Stints\HistoryRequest;
use App\Models\Stint;
use App\Stints\LocalDays;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** The finished stints as a CSV file, oldest first. Takes the same filters as the history. */
class ExportController extends Controller
{
    private const array COLUMNS = ['date', 'start', 'end', 'minutes', 'task', 'tags', 'planned minutes'];

    public function __invoke(HistoryRequest $request): StreamedResponse
    {
        $user = $request->owner();
        SecurityLog::write('history exported', $user);
        $stints = $request->filter()->stints($user)
            ->whereNotNull('ended_at')
            ->oldest('started_at')->oldest('id');

        return response()->streamDownload(function () use ($stints, $user): void {
            $file = fopen('php://output', 'w') ?: abort(500);

            // Excel reads the file as UTF-8 only when it starts with this mark.
            fwrite($file, "\xEF\xBB\xBF");
            fputcsv($file, self::COLUMNS, escape: '');

            foreach ($stints->lazy(500) as $stint) {
                fputcsv($file, $this->row($stint, $user->timezone), escape: '');
            }

            fclose($file);
        }, 'stint-'.new LocalDays($user->timezone)->today().'.csv', [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Cache-Control' => 'no-store, private',
        ]);
    }

    /** @return list<string> */
    private function row(Stint $stint, string $timezone): array
    {
        $start = $stint->started_at->setTimezone($timezone);
        $end = ($stint->ended_at ?? $stint->started_at)->setTimezone($timezone);

        return [
            $start->format('Y-m-d'),
            $start->format('H:i'),
            $end->format('H:i'),
            (string) round($start->diffInSeconds($end) / 60, 1),
            $this->text($stint->title),
            $this->text($stint->tags->map->name->join(', ')),
            (string) $stint->planned_minutes,
        ];
    }

    /** A cell that starts like a formula would run in Excel and Sheets; a quote makes it text. */
    private function text(string $cell): string
    {
        return preg_match('/^\s*[=+\-@\t\r]/', $cell) === 1 ? "'".$cell : $cell;
    }
}
