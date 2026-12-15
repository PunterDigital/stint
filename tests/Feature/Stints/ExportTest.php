<?php

namespace Tests\Feature\Stints;

class ExportTest extends StintTestCase
{
    public function test_the_file_has_local_times_and_every_finished_stint(): void
    {
        $this->user->update(['timezone' => 'Europe/Prague']);
        $this->stint('Write "big" report, part 2', '2026-07-01 22:30:00', '2026-07-01 23:15:30', ['deep', 'admin'])->update(['planned_minutes' => 45]);
        $this->stint('Emails', '2026-12-15 08:00:00', '2026-12-15 08:20:00');
        $this->stint('Running', '2026-12-15 11:00:00', null);
        $this->stint('Secret', '2026-12-15 08:00:00', '2026-12-15 08:20:00', user: $this->someoneElse());

        $response = $this->get('/history/export')->assertOk()
            ->assertHeader('Content-Type', 'text/csv; charset=UTF-8')
            ->assertDownload('stint-2026-12-15.csv');

        $this->assertSame(
            "\xEF\xBB\xBF".<<<'CSV'
            date,start,end,minutes,task,tags,"planned minutes"
            2026-07-02,00:30,01:15,45.5,"Write ""big"" report, part 2","admin, deep",45
            2026-12-15,09:00,09:20,20,Emails,,

            CSV,
            $response->streamedContent(),
        );
    }

    public function test_cells_that_look_like_formulas_become_text(): void
    {
        foreach (['=HYPERLINK("http://x")', '+1', '-2', '@SUM(A1)'] as $i => $title) {
            $this->stint($title, "2026-12-14 0{$i}:00:00", "2026-12-14 0{$i}:10:00", ['-dash']);
        }

        $rows = array_map(
            fn (string $line): array => str_getcsv($line, escape: ''),
            array_slice(explode("\n", trim($this->get('/history/export')->streamedContent())), 1),
        );

        $this->assertSame(["'=HYPERLINK(\"http://x\")", "'+1", "'-2", "'@SUM(A1)"], array_column($rows, 4));
        $this->assertSame(["'-dash"], array_unique(array_column($rows, 5)));
    }

    public function test_it_takes_the_filters_of_the_history(): void
    {
        $this->stint('Emails', '2026-12-10 09:00:00', '2026-12-10 09:10:00', ['admin']);
        $this->stint('Report', '2026-12-11 09:00:00', '2026-12-11 09:10:00');

        $csv = $this->get('/history/export?tag=admin&from=2026-12-01')->streamedContent();
        $this->assertStringContainsString('Emails', $csv);
        $this->assertStringNotContainsString('Report', $csv);
    }
}
