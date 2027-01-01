import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test as base } from '@playwright/test';
import type { APIRequestContext, Locator, Page } from '@playwright/test';

export { expect };

/** Where auth.setup.ts keeps the signed-in session, outside the repository. */
export const SIGNED_IN = join(
    tmpdir(),
    'stint-e2e',
    `signed-in-${process.env.E2E_PORT ?? 8860}.json`,
);

// Laravel takes a POST without a token when the browser says it comes from its own site.
const SAME_SITE = {
    'Sec-Fetch-Site': 'same-origin',
    Accept: 'application/json',
};

type Stint = { id: string; title: string; started_at: string };

/** Security and Widgets ask once per session: this opens them for the rest of it. */
export async function confirmPassword(page: Page): Promise<void> {
    await page.goto('/settings/widgets');
    await expect(
        page.getByRole('heading', { name: 'Is it you?' }),
    ).toBeVisible();
    await page.getByLabel('Password', { exact: true }).fill('password');
    await page.getByTestId('confirm-password-button').click();
    await expect(page).toHaveURL(/\/settings\/widgets$/);
}

/** E2ESeeder's stints have version 5 ids, everything made by a test has another version. */
const isSeeded = (stint: Stint) => stint.id[14] === '5';

/** Throw away what earlier tests made, so every test starts with nothing running today. */
async function cleanSlate(request: APIRequestContext): Promise<void> {
    const answer = await request.get('/data/stints', { headers: SAME_SITE });

    if (!answer.ok()) {
        return; // Not signed in: nothing to clean.
    }

    const { stints } = (await answer.json()) as { stints: Stint[] };

    for (const stint of stints.filter((s) => !isSeeded(s))) {
        const gone = await request.delete(`/data/stints/${stint.id}`, {
            headers: SAME_SITE,
        });
        expect(gone.status()).toBe(204);
    }
}

export const test = base.extend<{
    /** A test that goes offline on purpose says which console errors belong to that. */
    allowConsole: (pattern: RegExp) => void;
    slate: void;
}>({
    storageState: SIGNED_IN,

    // Every test fails on a console error or an uncaught page error.
    allowConsole: [
        async ({ page }, use) => {
            const errors: string[] = [];
            const allowed: RegExp[] = [];
            page.on('console', (message) => {
                // What the script policy would refuse is reported as information only.
                if (
                    message.type() === 'error' ||
                    message.text().includes('Content Security Policy')
                ) {
                    errors.push(message.text());
                }
            });
            page.on('pageerror', (error) => errors.push(error.message));

            await use((pattern) => allowed.push(pattern));

            expect(
                errors.filter((text) => !allowed.some((p) => p.test(text))),
                'console errors',
            ).toEqual([]);
        },
        { auto: true },
    ],

    slate: [
        async ({ context }, use) => {
            await cleanSlate(context.request);
            await context.addInitScript({ path: 'tests/e2e/fake-speech.js' });
            await use();
        },
        { auto: true },
    ],
});

// Zones without summer time, from eleven hours behind UTC to twelve ahead of it.
const ZONES = [
    'Pacific/Pago_Pago',
    'Pacific/Honolulu',
    'Pacific/Gambier',
    'Pacific/Pitcairn',
    'America/Phoenix',
    'America/Costa_Rica',
    'America/Panama',
    'America/Puerto_Rico',
    'America/Sao_Paulo',
    'America/Noronha',
    'Atlantic/Cape_Verde',
    'UTC',
    'Africa/Lagos',
    'Africa/Johannesburg',
    'Asia/Riyadh',
    'Asia/Dubai',
    'Asia/Tashkent',
    'Asia/Dhaka',
    'Asia/Bangkok',
    'Asia/Singapore',
    'Asia/Tokyo',
    'Australia/Brisbane',
    'Pacific/Guadalcanal',
    'Pacific/Tarawa',
];

/**
 * A place where it's this hour now. The page follows the server's clock, so a test about
 * midnight goes to where it is midnight instead of moving the browser's clock.
 */
export function placeWhereItIs(hour: number): string {
    const ahead = (hour - new Date().getUTCHours() + 24) % 24;

    return ZONES[(ahead > 12 ? ahead - 24 : ahead) + 11];
}

/** Tell the server where the browser is, as the page itself only does after it has loaded. */
export async function livesIn(page: Page, timezone: string): Promise<void> {
    const answer = await page.request.put('/data/timezone', {
        headers: SAME_SITE,
        data: { timezone },
    });
    expect(answer.status(), await answer.text()).toBe(204);
}

/** Start something at the server, this many minutes ago, before the page is opened. */
export async function startedEarlier(
    page: Page,
    title: string,
    minutesAgo: number,
): Promise<void> {
    const at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
    const answer = await page.request.post('/data/stints/start', {
        headers: SAME_SITE,
        data: {
            id: crypto.randomUUID(),
            title,
            tags: [],
            started_at: `${at.slice(0, 19)}Z`,
            planned_minutes: null,
            source: 'web',
        },
    });
    expect(answer.status(), await answer.text()).toBe(201);
}

/** What the microphone hears next. */
export async function hears(page: Page, phrase: string): Promise<void> {
    const set = (words: string) => {
        (window as unknown as { heard: string }).heard = words;
    };
    await page.addInitScript(set, phrase);
    await page.evaluate(set, phrase);
}

/** Changes are sent in the background: wait until the server has them all. */
export async function saved(page: Page): Promise<void> {
    await expect
        .poll(() => waiting(page), { message: 'changes not saved yet' })
        .toBe(0);
}

/** How many changes this browser still has to send. */
export function waiting(page: Page): Promise<number> {
    return page.evaluate(() =>
        Object.keys(localStorage)
            .filter((key) => key.startsWith('stint:outbox:'))
            .reduce(
                (count, key) =>
                    count +
                    (JSON.parse(localStorage.getItem(key) ?? '[]') as unknown[])
                        .length,
                0,
            ),
    );
}

/** Put a finished stint straight into the history. It started this many minutes ago. */
export async function addStint(
    page: Page,
    stint: {
        title: string;
        tags?: string[];
        minutesAgo: number;
        minutes: number;
        box?: number;
    },
): Promise<void> {
    const start = Date.now() - stint.minutesAgo * 60_000;
    const iso = (ms: number) => `${new Date(ms).toISOString().slice(0, 19)}Z`;
    const answer = await page.request.post('/data/stints', {
        headers: SAME_SITE,
        data: {
            id: crypto.randomUUID(),
            title: stint.title,
            tags: stint.tags ?? [],
            started_at: iso(start),
            ended_at: iso(start + stint.minutes * 60_000),
            planned_minutes: stint.box ?? null,
            source: 'web',
        },
    });
    expect(answer.status(), await answer.text()).toBe(201);
}

/** Type a line and press Enter. Works with nothing running and to switch. */
export async function startByTyping(page: Page, line: string): Promise<void> {
    await page.getByTestId('task-input').fill(line);
    await page.getByTestId('task-input').press('Enter');
}

/** The title of what runs, on the painted timer page. */
export function runningTitle(page: Page): Locator {
    return page.getByTestId('running-title');
}

/** The microphone is drawn twice, for phones and for computers. One of them shows. */
export function microphone(page: Page): Locator {
    return page.getByTestId('mic').filter({ visible: true });
}

/** A message that slides in, with its button. */
export function notice(page: Page, text: string | RegExp): Locator {
    return page.locator('[data-sonner-toast]').filter({ hasText: text });
}

export async function logIn(page: Page, email: string): Promise<void> {
    await page.goto('/login');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('password');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page.getByTestId('timer')).toBeVisible({ timeout: 15_000 });
}
