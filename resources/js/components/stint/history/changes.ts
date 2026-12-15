import { reactive } from 'vue';
import type { Stint } from '@/stint/types';

// The store only holds today. What the editor changes on older days is kept here, so a list
// that was loaded earlier shows it at once and until the server's own answer catches up.

type Change = { stint: Stint | null; at: number };

export const changes = reactive(new Map<string, Change>());

/** The store or the server knows better by now. */
export function forgetChange(id: string): void {
    changes.delete(id);
}

/** `null` means deleted. */
export function noteChange(id: string, stint: Stint | null): void {
    // The store always has the one that runs. A copy kept here would go on "running".
    if (stint?.ended_at === null) {
        forgetChange(id);
    } else {
        changes.set(id, { stint, at: Date.now() });
    }
}

/** An answer asked for after the change already has it in. */
export function settleChanges(stints: Stint[], askedAt: number): void {
    for (const { id } of stints) {
        const change = changes.get(id);

        if (change && change.at < askedAt) {
            changes.delete(id);
        }
    }
}
