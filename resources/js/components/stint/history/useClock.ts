import { useNow } from '@vueuse/core';
import { computed } from 'vue';
import type { ComputedRef } from 'vue';
import { useStint } from '@/stint/store';
import { localDay, toIso } from '@/stint/time';

/** Now and today for the history: by the second while something runs, otherwise by the half minute. */
export function useClock(): {
    nowMs: ComputedRef<number>;
    today: ComputedRef<string>;
} {
    const store = useStint();
    const now = useNow({ interval: 30_000 });

    return {
        nowMs: computed(() =>
            store.running.value
                ? Date.parse(store.running.value.started_at) +
                  store.elapsed.value * 1000
                : now.value.getTime(),
        ),
        today: computed(() =>
            localDay(toIso(now.value.getTime()), store.timezone.value),
        ),
    };
}
