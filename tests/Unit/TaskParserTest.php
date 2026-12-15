<?php

namespace Tests\Unit;

use App\Stints\TaskParser;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class TaskParserTest extends TestCase
{
    /** @return array{known_tags: list<string>, cases: list<array{in: string, title: string, tags: list<string>, minutes: int|null}>} */
    private static function fixture(): array
    {
        return json_decode((string) file_get_contents(__DIR__.'/../fixtures/parse-cases.json'), true, flags: JSON_THROW_ON_ERROR);
    }

    /** @return iterable<string, array{string, string, list<string>, int|null}> */
    public static function cases(): iterable
    {
        foreach (self::fixture()['cases'] as $i => $case) {
            yield $i.': '.$case['in'] => [$case['in'], $case['title'], $case['tags'], $case['minutes']];
        }
    }

    /** @param  list<string>  $tags */
    #[DataProvider('cases')]
    public function test_it_reads_the_line_like_the_fixture_says(string $in, string $title, array $tags, ?int $minutes): void
    {
        $task = (new TaskParser)->parse($in, self::fixture()['known_tags']);

        $this->assertSame([$title, $tags, $minutes], [$task->title, $task->tags, $task->plannedMinutes]);
    }

    public function test_it_copes_with_broken_and_unusual_text(): void
    {
        $parser = new TaskParser;

        $this->assertSame('Écrire', $parser->parse('écrire')->title);
        $this->assertSame('Write report', $parser->parse("write\u{00A0}report\n")->title);
        $this->assertSame([], $parser->parse('Write #! # ##x')->tags);
        $this->assertSame('', $parser->parse(" \n ")->title);
        $this->assertNotSame('', $parser->parse("bad \xC3\x28 bytes")->title);
        $this->assertSame(['a', 'b', 'c', 'd', 'e'], $parser->parse('X #a #b #c #d #e #f')->tags);
        $this->assertSame(['2026-goals'], $parser->parse('Plan tag 2026 goals', ['2026-goals'])->tags);
    }
}
