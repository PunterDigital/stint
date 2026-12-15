import { describe, expect, it, vi } from 'vite-plus/test';
import { ApiError, createApi } from './api';

type Reply = { status: number; body?: unknown; date?: string } | Error;

function setup(replies: Reply[], cookies = () => 'a=1; XSRF-TOKEN=abc%3D') {
    const calls: { url: string; init: RequestInit }[] = [];
    const onSignedOut = vi.fn<() => void>();
    const api = createApi({
        fetch: (url, init) => {
            calls.push({ url, init });
            const reply = replies.shift();

            if (!reply || reply instanceof Error) {
                return Promise.reject(reply ?? new Error('no more replies'));
            }

            const text =
                typeof reply.body === 'string'
                    ? reply.body
                    : JSON.stringify(reply.body ?? null);

            return Promise.resolve(
                new Response(reply.status === 204 ? null : text, {
                    status: reply.status,
                    headers: reply.date ? { Date: reply.date } : {},
                }),
            );
        },
        cookies,
        onSignedOut,
    });
    const header = (call: number, name: string) =>
        new Headers(calls[call].init.headers).get(name);

    return { api, calls, header, onSignedOut };
}

const failure = async (promise: Promise<unknown>): Promise<ApiError> => {
    const error: unknown = await promise.then(
        () => null,
        (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(ApiError);

    return error as ApiError;
};

describe('requests', () => {
    it('send JSON with the token from the cookie and read the clock', async () => {
        const { api, calls, header } = setup([
            {
                status: 200,
                body: { ok: 1 },
                date: 'Tue, 15 Dec 2026 09:00:00 GMT',
            },
        ]);
        const answer = await api.request('POST', '/data/x', { a: 1 });

        expect(answer).toEqual({
            data: { ok: 1 },
            at: Date.parse('2026-12-15T09:00:00Z'),
        });
        expect(header(0, 'X-XSRF-TOKEN')).toBe('abc=');
        expect(header(0, 'Accept')).toBe('application/json');
        expect(calls[0].init.body).toBe('{"a":1}');
    });

    it('take an answer without a body', async () => {
        const { api } = setup([{ status: 204 }]);

        expect((await api.request('DELETE', '/data/x')).data).toBeNull();
    });

    it('get a new token once after a 419 and try again', async () => {
        let token = 'old';
        const { api, calls, header } = setup(
            [{ status: 419 }, { status: 200, body: {} }, { status: 201 }],
            () => {
                const now = token;
                token = calls.length >= 1 ? 'new' : 'old';

                return `XSRF-TOKEN=${now}`;
            },
        );
        await api.request('POST', '/data/x', {});

        expect(calls.map((c) => c.url)).toEqual([
            '/data/x',
            '/data/state',
            '/data/x',
        ]);
        expect(header(0, 'X-XSRF-TOKEN')).toBe('old');
        expect(header(2, 'X-XSRF-TOKEN')).toBe('new');
    });

    it.each([
        ['a 401', [{ status: 401, body: { message: 'Unauthenticated.' } }]],
        ['a 419 twice', [{ status: 419 }, { status: 200 }, { status: 419 }]],
        ['a 419 and then a 401', [{ status: 419 }, { status: 401 }]],
    ])('are signed out after %s', async (_name, replies) => {
        const { api, onSignedOut } = setup([...replies]);
        const error = await failure(api.request('POST', '/data/x', {}));

        expect(error.kind).toBe('signed-out');
        expect(onSignedOut).toHaveBeenCalledOnce();
    });

    it('carry the messages of a 422', async () => {
        const { api } = setup([
            {
                status: 422,
                body: {
                    message: 'No.',
                    errors: { title: ['Give it a name.'] },
                },
            },
        ]);
        const error = await failure(api.request('POST', '/data/x', {}));

        expect(error).toMatchObject({
            kind: 'refused',
            status: 422,
            message: 'No.',
            errors: { title: ['Give it a name.'] },
        });
    });

    it.each<[string, Reply, string]>([
        ['no connection', new TypeError('Failed to fetch'), 'offline'],
        ['a crash page', { status: 500, body: '<html>' }, 'server'],
        ['a busy server', { status: 429, body: { message: 'x' } }, 'server'],
        ['a wifi sign-in page', { status: 200, body: '<html>' }, 'offline'],
        [
            'a missing stint',
            { status: 404, body: { message: 'Gone.' } },
            'refused',
        ],
        ['a clash', { status: 409, body: { message: '' } }, 'refused'],
        // Nothing of ours says no without a message, so these are kept and tried again.
        ['a Cloudflare challenge', { status: 403, body: '<html>' }, 'offline'],
        [
            'a proxy that speaks JSON',
            { status: 403, body: { error: 'x' } },
            'offline',
        ],
        ['an empty 403', { status: 403, body: '' }, 'offline'],
        ['nginx without the app', { status: 404, body: '<html>' }, 'offline'],
        [
            'nginx finding it too large',
            { status: 413, body: '<html>' },
            'offline',
        ],
        ['JSON that is no object', { status: 400, body: '"no"' }, 'offline'],
        ['an empty 502', { status: 502, body: '' }, 'server'],
    ])('tell apart %s', async (_name, reply, kind) => {
        const { api } = setup([reply]);

        expect((await failure(api.request('GET', '/data/x'))).kind).toBe(kind);
    });
});
