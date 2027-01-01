import type { Page } from '@playwright/test';
import {
    expect,
    notice,
    runningTitle,
    saved,
    startByTyping,
    test,
    waiting,
} from './fixtures';

const OFFLINE =
    /net::ERR_INTERNET_DISCONNECTED|net::ERR_FAILED|Failed to fetch|NetworkError/;

/** The service worker looks after the pages once it is in control. */
async function serviceWorkerReady(page: Page): Promise<void> {
    await expect
        .poll(() =>
            page.evaluate(() => navigator.serviceWorker.controller !== null),
        )
        .toBe(true);
}

test('start and stop keep working offline and are sent later', async ({
    page,
    context,
    allowConsole,
}) => {
    allowConsole(OFFLINE);
    await page.goto('/');
    await expect(page.getByTestId('task-input')).toBeVisible();

    await context.setOffline(true);
    await startByTyping(page, 'fix the gate');
    await expect(runningTitle(page)).toContainText('Fix the gate');
    await page.getByTestId('stop').click();
    await startByTyping(page, 'sweep the path');
    await expect(runningTitle(page)).toContainText('Sweep the path');
    expect(await waiting(page)).toBe(3);
    await expect(page.getByTestId('waiting')).toHaveText(
        'Waiting for a connection',
    );

    // Other pages need a connection, and say so.
    await page
        .getByRole('navigation', { name: 'Main' })
        .filter({ visible: true })
        .getByRole('link', { name: 'History' })
        .click();
    await expect(notice(page, 'No connection')).toBeVisible();

    await context.setOffline(false);
    await saved(page);
    await expect(page.getByTestId('waiting')).toHaveText('');

    await page.goto('/history');
    const rows = page.getByTestId('stint-row');
    await expect(rows.filter({ hasText: 'Fix the gate' })).toBeVisible();
    await expect(rows.filter({ hasText: 'Sweep the path' })).toHaveAttribute(
        'data-running',
        'true',
    );
});

test('changes the server is too busy for are sent again, in order', async ({
    page,
    allowConsole,
}) => {
    allowConsole(/429/);
    await page.goto('/');
    await expect(page.getByTestId('task-input')).toBeVisible();

    let refused = 0;
    await page.route('**/data/stints/**', async (route) => {
        if (route.request().method() !== 'GET' && refused < 2) {
            refused += 1;
            await route.fulfill({
                status: 429,
                headers: { 'Retry-After': '1' },
                json: { message: 'Too Many Attempts.' },
            });

            return;
        }

        await route.continue();
    });

    await startByTyping(page, 'paint the fence');
    await page.getByTestId('stop').click();
    await startByTyping(page, 'water the plants');
    await expect.poll(() => refused, { timeout: 15_000 }).toBe(2);
    await expect.poll(() => waiting(page), { timeout: 30_000 }).toBe(0);

    await page.goto('/history');
    const rows = page.getByTestId('stint-row');
    await expect(rows.filter({ hasText: 'Paint the fence' })).toHaveCount(1);
    await expect(rows.filter({ hasText: 'Water the plants' })).toHaveAttribute(
        'data-running',
        'true',
    );
});

test('opening Stint offline says so, and opens it when the connection is back', async ({
    page,
    context,
    allowConsole,
}) => {
    allowConsole(OFFLINE);
    await page.goto('/');
    await serviceWorkerReady(page);

    await context.setOffline(true);
    await page.reload();
    await expect(
        page.getByRole('heading', { name: 'No connection' }),
    ).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByTestId('timer')).toBeVisible({ timeout: 15_000 });
});

test('the service worker keeps build files and the offline page, nothing else', async ({
    page,
}) => {
    await page.goto('/');
    await serviceWorkerReady(page);
    // Caches in front of the server keep /sw.js for months: a new one needs a new address.
    expect(
        await page.evaluate(
            () => navigator.serviceWorker.controller?.scriptURL,
        ),
    ).toMatch(/\/sw\.js\?v=[0-9a-f]{12}$/);
    await page.goto('/history');
    await expect(page.getByTestId('stint-row').first()).toBeVisible();

    const kept = () =>
        page.evaluate(async () => {
            const paths: string[] = [];

            for (const name of await caches.keys()) {
                const cache = await caches.open(name);

                for (const request of await cache.keys()) {
                    paths.push(new URL(request.url).pathname);
                }
            }

            return paths;
        });

    await expect
        .poll(async () =>
            (await kept()).some((path) => path.startsWith('/build/assets/')),
        )
        .toBe(true);
    expect(
        (await kept()).filter(
            (path) =>
                path !== '/offline.html' && !path.startsWith('/build/assets/'),
        ),
    ).toEqual([]);
});

test('the manifest is complete and its icons exist', async ({ request }) => {
    const answer = await request.get('/manifest.webmanifest');
    expect(answer.ok()).toBe(true);
    const manifest = (await answer.json()) as {
        name: string;
        display: string;
        start_url: string;
        icons: { src: string; purpose: string }[];
        shortcuts: { name: string; url: string }[];
    };

    expect(manifest).toMatchObject({
        name: 'Stint',
        display: 'standalone',
        start_url: '/',
    });
    expect(manifest.icons.map((icon) => icon.purpose)).toContain('maskable');
    expect(manifest.shortcuts).toContainEqual(
        expect.objectContaining({ name: 'Start by voice', url: '/?voice=1' }),
    );

    for (const { src } of [
        ...manifest.icons,
        { src: '/favicon.ico' },
        { src: '/favicon.svg' },
        { src: '/apple-touch-icon.png' },
    ]) {
        expect((await request.get(src)).ok(), src).toBe(true);
    }
});
