// JSON requests to this app's own /data routes, with errors the caller can tell apart.

export type ApiErrorKind =
    /** No answer: offline, or it took too long. Worth trying again. */
    | 'offline'
    /** The server had a problem (5xx) or is busy (429). Worth trying again. */
    | 'server'
    /** Signed out. Worth trying again after signing in. */
    | 'signed-out'
    /** The server understood and said no. Trying again gives the same answer. */
    | 'refused';

export class ApiError extends Error {
    constructor(
        readonly kind: ApiErrorKind,
        message: string,
        readonly status = 0,
        /** Per field, from a 422. */
        readonly errors: Record<string, string[]> = {},
    ) {
        super(message);
        this.name = 'ApiError';
    }
}

export type ApiAnswer<T> = {
    data: T;
    /** The server's clock when it answered, if it said. */
    at: number | null;
};

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type Api = {
    request: <T>(
        method: Method,
        path: string,
        body?: unknown,
    ) => Promise<ApiAnswer<T>>;
};

export type ApiDeps = {
    fetch: (url: string, init: RequestInit) => Promise<Response>;
    /** document.cookie */
    cookies: () => string;
    onSignedOut: () => void;
    timeoutMs?: number;
};

const WORTH_RETRYING = new Set([408, 425, 429]);

function xsrfToken(cookies: string): string | null {
    const match = /(?:^|;\s*)XSRF-TOKEN=([^;]*)/.exec(cookies);

    return match ? decodeURIComponent(match[1]) : null;
}

/**
 * The error part of one of our answers: they always say why in `message`. Null when something
 * in between answered (Cloudflare, nginx, a company proxy), whatever the status.
 */
function readProblem(body: unknown): {
    message: string;
    errors?: Record<string, string[]>;
} | null {
    return typeof body === 'object' &&
        body !== null &&
        'message' in body &&
        typeof body.message === 'string'
        ? { ...body, message: body.message }
        : null;
}

/** Not our answer, so not our no: the change is kept and tried again. */
function notOurs(status: number): ApiError {
    return new ApiError(
        status >= 500 ? 'server' : 'offline',
        "Stint didn't answer properly.",
        status,
    );
}

export function createApi(deps: ApiDeps): Api {
    async function send(
        method: Method,
        path: string,
        body: unknown,
    ): Promise<Response> {
        const headers: Record<string, string> = {
            Accept: 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
        };
        const token = xsrfToken(deps.cookies());

        if (token !== null) {
            headers['X-XSRF-TOKEN'] = token;
        }

        if (body !== undefined) {
            headers['Content-Type'] = 'application/json';
        }

        try {
            return await deps.fetch(path, {
                method,
                headers,
                body: body === undefined ? undefined : JSON.stringify(body),
                credentials: 'same-origin',
                // A start still reaches the server when the tab is closed right after it.
                keepalive: method !== 'GET',
                signal: AbortSignal.timeout(deps.timeoutMs ?? 15_000),
            });
        } catch {
            throw new ApiError(
                'offline',
                "There's no connection to Stint right now.",
            );
        }
    }

    function signedOut(status: number): ApiError {
        deps.onSignedOut();

        return new ApiError('signed-out', 'You are signed out.', status);
    }

    return {
        async request<T>(method: Method, path: string, body?: unknown) {
            let response = await send(method, path, body);

            if (response.status === 419) {
                // The page is older than the session. Any GET sets a new cookie.
                const renewed = await send('GET', '/data/state', undefined);

                if (renewed.status === 401) {
                    throw signedOut(401);
                }

                response = await send(method, path, body);
            }

            if (response.status === 401 || response.status === 419) {
                throw signedOut(response.status);
            }

            let json: unknown = null;

            try {
                const text = await response.text();
                json = text === '' ? null : JSON.parse(text);
            } catch {
                // Cut off half way, or not our server: a hotel's sign-in page answers 200 too.
                throw notOurs(response.status);
            }

            if (!response.ok) {
                const problem = readProblem(json);

                if (problem === null) {
                    throw notOurs(response.status);
                }

                throw new ApiError(
                    kindOf(response.status),
                    problem.message || "Stint couldn't do that.",
                    response.status,
                    problem.errors ?? {},
                );
            }

            const date = Date.parse(response.headers.get('Date') ?? '');

            return {
                data: json as T,
                at: Number.isNaN(date) ? null : date,
            };
        },
    };
}

function kindOf(status: number): ApiErrorKind {
    return status >= 500 || status < 400 || WORTH_RETRYING.has(status)
        ? 'server'
        : 'refused';
}
