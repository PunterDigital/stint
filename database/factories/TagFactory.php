<?php

namespace Database\Factories;

use App\Enums\TagColor;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Tag> */
class TagFactory extends Factory
{
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'name' => fake()->unique()->lexify('tag-?????'),
            'color' => fake()->randomElement(TagColor::cases()),
        ];
    }
}
