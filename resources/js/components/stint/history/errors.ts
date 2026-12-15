import { ApiError } from '@/stint/api';

/** The messages of a refused change by field, first one each. "tags.2" belongs to "tags". */
export function fieldErrors(error: unknown): Record<string, string> {
    const found: Record<string, string> = {};

    if (error instanceof ApiError) {
        for (const [key, messages] of Object.entries(error.errors)) {
            found[key.split('.')[0]] ??= messages[0];
        }
    }

    return found;
}

/** One sentence for a failure that isn't about a field. */
export function problemText(error: unknown): string {
    if (!(error instanceof ApiError)) {
        return "That didn't work. Try again.";
    }

    return error.status === 404
        ? "It isn't there any more. It may have been deleted on another device."
        : error.message;
}
