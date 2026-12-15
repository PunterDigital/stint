import type { Page } from '@playwright/test';
import {
    expect,
    hears,
    microphone,
    notice,
    runningTitle,
    startByTyping,
    test,
} from './fixtures';

test('after Stop the next task can be typed at once', async ({ page }) => {
    await page.goto('/');
    await startByTyping(page, 'vacuum the stairs');
    await page.getByTestId('stop').click();
    // No waiting: the first letters used to get lost, and a "v" started the microphone.
    await page.keyboard.type('vote');
    await expect(page.getByTestId('task-input')).toHaveValue('vote');
    await expect(page.getByTestId('voice')).toHaveCount(0);
});

test('/ goes to the task line, idle and running', async ({ page }) => {
    await page.goto('/');
    const input = page.getByTestId('task-input');
    await input.blur();
    await page.keyboard.press('/');
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('');

    await startByTyping(page, 'oil the hinges');
    await expect(runningTitle(page)).toBeVisible();
    await expect(page.getByTestId('keys')).toContainText('/ to type');
    await page.keyboard.press('/');
    await expect(page.getByLabel('Switch to something else')).toBeFocused();
    await page.keyboard.type('either/or');
    await expect(page.getByLabel('Switch to something else')).toHaveValue(
        'either/or',
    );
});

for (const key of ['v', 'Space', 'Enter']) {
    test(`${key} while listening means done, and keeps the words`, async ({
        page,
    }) => {
        await page.goto('/');
        await hears(page, 'call the plumber about the kitchen');
        await page.getByTestId('task-input').blur();
        await page.keyboard.press('v');
        // The first two words are in; the rest would come a second later.
        await expect(page.getByTestId('voice-words')).toContainText('call the');
        await page.keyboard.press(key);
        await expect(runningTitle(page)).toContainText('Call the');
        await expect(page.getByTestId('voice')).toHaveCount(0);
    });
}

test('one tap switches to a recent task', async ({ page }) => {
    await page.goto('/');
    await startByTyping(page, 'reply to emails');
    const rows = page.getByTestId('switch-to').filter({ visible: true });
    await expect(rows).toHaveCount(4);
    await expect(rows.filter({ hasText: 'Reply to emails' })).toHaveCount(0);

    const title = (
        (await rows.first().locator('.font-medium').textContent()) ?? ''
    ).trim();
    await rows.first().click();
    await expect(runningTitle(page)).toContainText(title);
    await notice(page, `Started ${title}`)
        .getByRole('button', { name: 'Undo' })
        .click();
    await expect(runningTitle(page)).toContainText('Reply to emails');
});

test('"Started earlier?" refuses a time that is still to come', async ({
    page,
}) => {
    await page.goto('/');
    await startByTyping(page, 'write the minutes');
    await page.getByTestId('started-earlier').click();

    const field = page.getByTestId('started-at-time');
    const [hours, minutes] = (await field.inputValue()).split(':').map(Number);
    const soon = hours * 60 + minutes + 5;
    test.skip(soon >= 24 * 60, 'in five minutes it is another day');
    await field.fill(
        [Math.floor(soon / 60), soon % 60]
            .map((n) => String(n).padStart(2, '0'))
            .join(':'),
    );
    await page.getByTestId('started-at-submit').click();
    await expect(page.getByRole('alert')).toContainText(
        'Pick a time before that.',
    );
    await expect(
        page.getByTestId('timer').getByRole('timer'),
    ).toHaveAccessibleName('under 1 min');
});

test.describe('on a phone', () => {
    test.use({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
    });

    const doubleTap = async (page: Page, testId: string) => {
        const box = await page
            .getByTestId(testId)
            .filter({ visible: true })
            .boundingBox();
        const x = box!.x + box!.width / 2;
        const y = box!.y + box!.height / 2;
        await page.touchscreen.tap(x, y);
        await page.touchscreen.tap(x, y);
    };

    test('a double tap on Stop only stops', async ({ page }) => {
        await page.goto('/');
        await startByTyping(page, 'rake the leaves');
        await expect(page.getByTestId('stop')).toBeVisible();
        await page.waitForTimeout(500);
        await doubleTap(page, 'stop');
        await expect(notice(page, 'Stopped Rake the leaves')).toBeVisible();
        await expect(page.getByTestId('voice')).toHaveCount(0);

        // A little later the microphone in the same place works.
        await page.waitForTimeout(500);
        await microphone(page).tap();
        await expect(page.getByTestId('voice')).toBeVisible();
    });

    test('a double tap on the microphone goes on listening', async ({
        page,
    }) => {
        await page.goto('/');
        await page.waitForTimeout(500);
        await doubleTap(page, 'mic');
        await page.waitForTimeout(300);
        await expect(page.getByTestId('voice-words')).toContainText(
            'Listening',
        );
        await expect(page.getByTestId('voice-message')).toHaveCount(0);
    });

    test('the tasks to switch to are in reach', async ({ page }) => {
        await page.goto('/');
        await startByTyping(page, 'reply to emails');
        const rows = page.getByTestId('switch-to').filter({ visible: true });
        await expect(rows).toHaveCount(3);

        // Above the Stop button, without scrolling.
        const dock = await page.getByTestId('dock').boundingBox();
        const last = await rows.last().boundingBox();
        expect(last!.y + last!.height).toBeLessThanOrEqual(dock!.y + 1);
    });

    test('nothing is cut off with text at 200%', async ({ page }) => {
        await page.addInitScript(() => {
            document.addEventListener('DOMContentLoaded', () => {
                document.documentElement.style.fontSize = '200%';
            });
        });
        await page.goto('/');
        await startByTyping(page, 'reply to emails #admin 25m');
        await expect(runningTitle(page)).toBeVisible();

        for (const path of ['/', '/history', '/history?view=tasks']) {
            await page.goto(path);
            await page.waitForLoadState('networkidle');
            expect(
                await page.evaluate(() => document.documentElement.scrollWidth),
                path,
            ).toBeLessThanOrEqual(390);
        }

        await page.goto('/');
        const clock = await page.getByTestId('clock').boundingBox();
        const dock = await page.getByTestId('dock').boundingBox();
        expect(clock!.y + clock!.height).toBeLessThan(dock!.y);
        // One row of buttons.
        expect(dock!.height).toBeLessThan(140);

        await runningTitle(page).click();
        for (const id of ['editor-save', 'editor-delete']) {
            await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });
        }
    });
});
