<?php

namespace Database\Factories;

use App\Models\Stint;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Stint> */
class StintFactory extends Factory
{
    public function definition(): array
    {
        $start = now()->subHours(3)->startOfSecond();

        return [
            'user_id' => User::factory(),
            'title' => 'Write report',
            'started_at' => $start,
            'ended_at' => $start->copy()->addMinutes(30),
            'planned_minutes' => null,
            'source' => 'web',
        ];
    }

    public function running(): static
    {
        return $this->state(fn () => [
            'started_at' => now()->subMinutes(10)->startOfSecond(),
            'ended_at' => null,
        ]);
    }
}
