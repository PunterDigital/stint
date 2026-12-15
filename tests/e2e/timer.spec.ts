import {
    expect,
    microphone,
    notice,
    runningTitle,
    saved,
    startByTyping,
    test,
} from './fixtures';

test('typing a line and pressing Enter starts it, and Stop ends it', async ({
    page,
}) => {
    await page.goto('/');
    const input = page.getByTestId('task-input');
    await expect(input).toBeFocused();

    await input.fill('plan the launch #admin 25m');
    await expect(
        page.getByRole('button', { name: 'Remove tag admin' }),
    ).toBeVisible();
    await expect(page.getByTestId('box-25')).toHaveAttribute(
        'aria-pressed',
        'true',
    );
    await input.press('Enter');

    await expect(runningTitle(page)).toContainText('Plan the launch');
    await expect(
        page.getByTestId('tag-chip').filter({ hasText: 'admin' }),
    ).toBeVisible();
    await expect(page.getByTestId('timer').getByRole('timer')).toBeVisible();
    await expect(page.locator('[data-painted="true"]')).toBeVisible();

    // The server has it too, not only this screen.
    await saved(page);
    await page.reload();
    await expect(runningTitle(page)).toContainText('Plan the launch');

    await page.getByTestId('stop').click();
    await expect(notice(page, 'Stopped Plan the launch')).toBeVisible();
    await expect(page.getByTestId('task-input')).toBeVisible();
    await expect(page.locator('[data-painted="false"]')).toBeVisible();
    await saved(page);
    await page.reload();
    await expect(page.getByTestId('task-input')).toBeVisible();
});

test('a tag or box can be taken off before starting', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('task-input').fill('sort the cables #admin');
    await page.getByRole('button', { name: 'Remove tag admin' }).click();
    await page.getByTestId('box-45').click();
    await page.getByTestId('start').click();

    await expect(runningTitle(page)).toContainText('Sort the cables');
    await expect(page.getByTestId('tag-chip')).toHaveCount(0);
    await expect(page.getByTestId('progress-status')).toContainText('45 min');
});

test('a task done before is suggested with its usual time', async ({
    page,
}) => {
    await page.goto('/');
    await page.getByTestId('task-input').fill('write rep');
    const suggestion = page
        .getByTestId('suggestion')
        .filter({ hasText: 'Write report' });
    await expect(suggestion).toContainText(/usually .*min/);
    await suggestion.click();

    await expect(runningTitle(page)).toContainText('Write report');
    await expect(
        page.getByTestId('tag-chip').filter({ hasText: 'deep' }),
    ).toBeVisible();
    await expect(page.getByTestId('progress')).toContainText(/usually/i);
});

test('one tap starts a recent task again', async ({ page }) => {
    await page.goto('/');
    const recent = page.getByTestId('recent').first();
    const title = (await recent.locator('.font-medium').textContent()) ?? '';
    await recent.click();
    await expect(runningTitle(page)).toContainText(title.trim());
});

test('starting something else switches, and Undo goes back', async ({
    page,
}) => {
    await page.goto('/');
    await startByTyping(page, 'first thing');
    await expect(runningTitle(page)).toContainText('First thing');

    await page.getByLabel('Switch to something else').fill('second thing');
    await page.getByLabel('Switch to something else').press('Enter');
    await expect(runningTitle(page)).toContainText('Second thing');

    await notice(page, 'Started Second thing')
        .getByRole('button', { name: 'Undo' })
        .click();
    await expect(runningTitle(page)).toContainText('First thing');
    await saved(page);
    await page.reload();
    await expect(runningTitle(page)).toContainText('First thing');

    await page.getByLabel('Switch to something else').fill('third thing');
    await page.getByLabel('Switch to something else').press('Enter');
    await saved(page);
    await page.goto('/history');
    await expect(
        page.getByTestId('stint-row').filter({ hasText: 'First thing' }),
    ).toBeVisible();
    await expect(
        page.getByTestId('stint-row').filter({ hasText: 'Third thing' }),
    ).toHaveAttribute('data-running', 'true');
    await expect(
        page.getByTestId('stint-row').filter({ hasText: 'Second thing' }),
    ).toHaveCount(0);
});

test('a start can be moved back, and a stint thrown away with Undo', async ({
    page,
}) => {
    await page.goto('/');
    await startByTyping(page, 'water the plants');
    await page.getByTestId('started-earlier').click();
    await page.getByTestId('earlier-5').click();
    await expect(
        page.getByTestId('timer').getByRole('timer', { name: '5 min' }),
    ).toBeVisible();

    await page.getByTestId('discard').click();
    await expect(page.getByTestId('task-input')).toBeVisible();
    await notice(page, 'Discarded Water the plants')
        .getByRole('button', { name: 'Undo' })
        .click();
    await expect(runningTitle(page)).toContainText('Water the plants');
});

test('what runs stays in sight on other pages', async ({ page }) => {
    await page.goto('/');
    await startByTyping(page, 'read the manual');
    await page
        .getByRole('navigation', { name: 'Main' })
        .filter({ visible: true })
        .getByRole('link', { name: 'Settings' })
        .click();

    const bar = page.getByTestId('running-bar');
    await expect(bar).toContainText('Read the manual');
    await page.getByTestId('running-bar-stop').click();
    await expect(bar).toHaveCount(0);
});

test('there is a microphone button', async ({ page }) => {
    await page.goto('/');
    await expect(microphone(page)).toHaveAccessibleName(/Say what you/);
});
