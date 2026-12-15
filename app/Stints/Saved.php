<?php

namespace App\Stints;

use App\Models\Stint;

final readonly class Saved
{
    /**
     * @param  bool  $created  false when the id was stored before (an offline replay)
     * @param  Stint|null  $stopped  what was running and ended because of this
     */
    public function __construct(
        public Stint $stint,
        public bool $created = true,
        public ?Stint $stopped = null,
    ) {}
}
