<?php

namespace Tests\Unit;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Process\Process;

class PackageAgeTest extends TestCase
{
    private string $folder;

    protected function setUp(): void
    {
        $this->folder = sys_get_temp_dir().'/stint-package-age-'.uniqid();
        mkdir($this->folder);
    }

    protected function tearDown(): void
    {
        array_map(unlink(...), glob($this->folder.'/*') ?: []);
        rmdir($this->folder);
    }

    /** @param  array<string, array{string, string|null}>  $packages  name => [version, age] */
    private function lock(string $name, array $packages): string
    {
        $json = [];

        foreach ($packages as $package => [$version, $age]) {
            $json[] = ['name' => $package, 'version' => $version, ...($age === null ? [] : ['time' => date(DATE_ATOM, (int) strtotime($age))])];
        }

        // One in each list: dev packages run on our machines too.
        file_put_contents($this->folder.'/'.$name, json_encode(['packages' => array_slice($json, 1), 'packages-dev' => array_slice($json, 0, 1)]));

        return $this->folder.'/'.$name;
    }

    /**
     * @param  array<string, array{string, string|null}>  $after
     * @param  array<string, mixed>  $ignore
     */
    private function check(array $after, array $ignore = []): Process
    {
        $before = ['a/old' => ['v1.0.0', '-1 day'], 'a/other' => ['2.0.0', '-90 days']];
        file_put_contents($this->folder.'/composer.json', json_encode(['config' => ['policy' => ['cooldown' => ['ignore' => $ignore]]]]));

        $process = new Process([
            PHP_BINARY,
            __DIR__.'/../../scripts/package-age.php',
            $this->lock('before.lock', $before),
            $this->lock('after.lock', [...$before, ...$after]),
            $this->folder.'/composer.json',
        ]);
        $process->run();

        return $process;
    }

    public function test_only_changed_packages_have_to_be_a_week_old(): void
    {
        $this->assertSame(0, $this->check([])->getExitCode());
        $this->assertSame(0, $this->check(['a/old' => ['v1.0.1', '-8 days'], 'b/new' => ['1.0.0', '-8 days']])->getExitCode());

        foreach ([['a/old' => ['v1.0.1', '-6 days']], ['a/other' => ['2.0.1', '-6 days']], ['b/new' => ['1.0.0', null]]] as $after) {
            $refused = $this->check($after);
            $this->assertSame(1, $refused->getExitCode());
            $this->assertStringContainsString((string) array_key_first($after), $refused->getOutput());
        }
    }

    public function test_a_named_security_fix_goes_through_for_that_version_only(): void
    {
        $after = ['a/old' => ['v1.0.1', '-1 day']];

        $this->assertSame(0, $this->check($after, ['a/old' => ['constraint' => '1.0.1', 'reason' => 'GHSA-1']])->getExitCode());
        $this->assertSame(1, $this->check($after, ['a/old' => ['constraint' => '1.0.0', 'reason' => 'GHSA-1']])->getExitCode());
        $this->assertSame(1, $this->check($after, ['a/old' => ['constraint' => '1.0.1']])->getExitCode());
        $this->assertSame(1, $this->check($after, ['a/old' => 'GHSA-1'])->getExitCode());
    }

    public function test_the_project_waits_a_week_and_runs_no_composer_plugins(): void
    {
        $root = __DIR__.'/../../';
        $config = json_decode((string) file_get_contents($root.'composer.json'))->config;

        $this->assertSame('7 days', $config->policy->cooldown->period);
        $this->assertEquals(new \stdClass, $config->{'allow-plugins'});
        $this->assertStringContainsString('min-release-age=7', (string) file_get_contents($root.'.npmrc'));
        $this->assertSame(3, substr_count((string) file_get_contents($root.'.github/dependabot.yml'), 'default-days: 7'));
    }
}
