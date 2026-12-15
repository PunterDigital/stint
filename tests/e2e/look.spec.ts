import type { Page } from '@playwright/test';
import { expect, runningTitle, startByTyping, test } from './fixtures';

const PAGES = [
    '/',
    '/history',
    '/history?view=tasks',
    '/settings/profile',
    '/settings/security',
    '/settings/tags',
    '/settings/widgets',
    '/settings/appearance',
];

/** Controls and text that stick out at the side. The settings menu may: it scrolls. */
function tooWide(page: Page): Promise<string[]> {
    return page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        const out = [
            ...document.querySelectorAll('a, button, input, h1, h2, p'),
        ]
            .filter((el) => !el.closest('nav[aria-label="Settings"]'))
            .filter((el) => {
                const box = el.getBoundingClientRect();

                return (
                    box.width > 1 &&
                    box.height > 1 &&
                    (box.right > width + 1 || box.left < -1)
                );
            })
            .map(
                (el) => `${el.tagName}: ${el.textContent.trim().slice(0, 40)}`,
            );

        return document.documentElement.scrollWidth > width
            ? [`page is ${document.documentElement.scrollWidth}px wide`, ...out]
            : out;
    });
}

test.describe('on a small phone', () => {
    test.use({
        viewport: { width: 320, height: 568 },
        isMobile: true,
        hasTouch: true,
    });

    test('nothing sticks out at 320 px', async ({ page }) => {
        for (const path of PAGES) {
            await page.goto(path);
            await expect(page.getByRole('heading').first()).toBeAttached();
            await page.waitForLoadState('networkidle');
            expect(await tooWide(page), path).toEqual([]);
        }

        for (const device of ['iPhone', 'Mac', 'Android', 'Windows']) {
            await page.goto('/settings/widgets');
            await page.getByRole('tab', { name: device }).tap();
            expect(await tooWide(page), device).toEqual([]);
        }
    });

    test('the timer works with a thumb', async ({ page }) => {
        await page.goto('/');
        // The keyboard would cover the page.
        await expect(page.getByTestId('task-input')).not.toBeFocused();
        await startByTyping(
            page,
            'a rather long title that has to wrap on a phone #admin 25m',
        );
        await expect(runningTitle(page)).toBeVisible();
        expect(await tooWide(page)).toEqual([]);

        const stop = page.getByTestId('stop');
        await expect(stop).toBeInViewport({ ratio: 1 });
        await stop.tap();
        await expect(page.getByTestId('task-input')).toBeVisible();
    });
});

/** The colour of the phone's status bar. */
const statusBar = (page: Page) =>
    page.locator('meta[name="theme-color"]').first().getAttribute('content');

test.describe('with a dark system', () => {
    test.use({ colorScheme: 'dark' });

    test('every page is dark, and what runs still paints the timer', async ({
        page,
    }) => {
        for (const path of PAGES) {
            await page.goto(path);
            await expect(page.locator('html')).toHaveClass(/dark/);
            await expect(page.locator('body')).toHaveCSS(
                'background-color',
                'rgb(16, 18, 27)',
            );
        }

        await page.goto('/');
        await expect.poll(() => statusBar(page)).toBe('#10121b');
        await startByTyping(page, 'look at the stars');
        await expect(page.locator('[data-painted="true"]')).toBeVisible();
        await expect.poll(() => statusBar(page)).toBe('#2b48e0');
    });
});

test('the theme can be chosen', async ({ page }) => {
    await page.goto('/settings/appearance');
    await page.getByTestId('theme-dark').click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect.poll(() => statusBar(page)).toBe('#10121b');
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(page.getByTestId('theme-dark')).toHaveAttribute(
        'aria-pressed',
        'true',
    );
});
