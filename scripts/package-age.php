<?php

// php scripts/package-age.php <lock file before> <lock file after> <composer.json>
//
// Stops a pull request that locks a Composer package released less than 7 days ago. Only
// packages the pull request changes count. A security update that can't wait is named in
// composer.json, with its exact version:
//
//   "policy": {"cooldown": {"period": "7 days", "ignore": {
//       "vendor/package": {"constraint": "1.2.3", "reason": "GHSA-..."}
//   }}}

const DAYS = 7;

[, $before, $after, $composer] = $argv;

/** @return array<string, array{version: string, time: string}> */
function packages(string $lockFile): array
{
    $lock = json_decode((string) file_get_contents($lockFile), true, flags: JSON_THROW_ON_ERROR);
    $packages = [];

    foreach ([...$lock['packages'], ...$lock['packages-dev']] as $package) {
        $packages[$package['name']] = ['version' => $package['version'], 'time' => $package['time'] ?? ''];
    }

    return $packages;
}

$old = packages($before);
$exceptions = json_decode((string) file_get_contents($composer), true, flags: JSON_THROW_ON_ERROR)['config']['policy']['cooldown']['ignore'] ?? [];
$tooNew = [];

foreach (packages($after) as $name => $package) {
    if (($old[$name]['version'] ?? null) === $package['version']) {
        continue;
    }

    // No date is as good as too new: then a person has to look.
    $released = strtotime($package['time']);

    if ($released !== false && $released <= time() - DAYS * 86400) {
        continue;
    }

    $rule = is_array($exceptions[$name] ?? null) ? $exceptions[$name] : [];

    if (($rule['constraint'] ?? '') === ltrim($package['version'], 'v') && ($rule['reason'] ?? '') !== '') {
        echo "{$name} {$package['version']} is new, let through: {$rule['reason']}\n";

        continue;
    }

    $tooNew[] = "{$name} {$package['version']}, released ".($package['time'] ?: 'on an unknown date');
}

if ($tooNew !== []) {
    echo 'Released less than '.DAYS." days ago:\n  ".implode("\n  ", $tooNew)."\n";
    echo "Wait, or name the security fix in composer.json (see scripts/package-age.php).\n";

    exit(1);
}

echo 'Every changed package is at least '.DAYS." days old.\n";
