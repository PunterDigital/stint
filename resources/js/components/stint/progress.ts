export type Progress = {
    /** All in percent of the width. */
    block: number;
    /** Where the planned or usual time ends. */
    end: number;
    /** The part of the block past the end. */
    over: number;
    /** Where the usual time is, when the line measures a box. */
    usual: number | null;
};

/** Room kept after the end, so going over is visible as going past something. */
const END_AT = 0.88;

/** Elapsed time against a box, or against the usual time when there's no box. */
export function progressOf(
    elapsed: number,
    target: number,
    usual: number | null = null,
): Progress {
    // A usual time far past the box would squeeze the box into a corner.
    const mark = usual !== null && usual <= target * 2 ? usual : null;
    const scale = Math.max(Math.max(target, mark ?? 0) / END_AT, elapsed);
    const percent = (seconds: number): number => (seconds / scale) * 100;

    return {
        block: percent(Math.min(elapsed, target)),
        end: percent(target),
        over: percent(Math.max(0, elapsed - target)),
        usual: mark === null ? null : percent(mark),
    };
}

/**
 * Whole minutes left, counting the one that's going: a new 25 min box has "25 min" left.
 * The target loses its seconds first, as it does where it's shown: a usual time of 38:30
 * reads "38 min", so it can't start with 39 to go.
 */
export const minutesLeft = (elapsed: number, target: number): number =>
    Math.max(1, Math.ceil((Math.floor(target / 60) * 60 - elapsed) / 60));

const HOUR = 3600;
const ASK_EVERY = 4 * HOUR;

/** Has this been going so long that the person has probably forgotten it? */
export function looksForgotten(
    elapsed: number,
    usual: number | null,
    /** How long it had been going when they last said "Yes". */
    saidYesAt: number | null,
): boolean {
    if (saidYesAt !== null && elapsed - saidYesAt < ASK_EVERY) {
        return false;
    }

    return (
        elapsed > ASK_EVERY ||
        (usual !== null && elapsed > HOUR && elapsed > usual * 3)
    );
}
