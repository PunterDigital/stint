import {
    expect,
    hears,
    microphone,
    notice,
    runningTitle,
    saved,
    test,
} from './fixtures';

test('saying a task starts it, with its tag and box', async ({ page }) => {
    await page.goto('/');
    await hears(page, 'write report hashtag admin for 30 minutes');
    await microphone(page).click();

    // The words show while they are being said.
    await expect(page.getByTestId('voice-words')).toContainText('write report');

    await expect(runningTitle(page)).toContainText('Write report');
    await expect(
        page.getByTestId('tag-chip').filter({ hasText: 'admin' }),
    ).toBeVisible();
    await expect(page.getByTestId('progress-status')).toContainText('30 min');
    await saved(page);
    await page.reload();
    await expect(runningTitle(page)).toContainText('Write report');
});

test('Space on the empty line starts listening', async ({ page }) => {
    await page.goto('/');
    await hears(page, 'water the plants');
    await expect(page.getByTestId('task-input')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(runningTitle(page)).toContainText('Water the plants');
});

test('Undo takes back a start that was heard wrong', async ({ page }) => {
    await page.goto('/');
    await hears(page, 'right report');
    await page.getByTestId('task-input').blur();
    await page.keyboard.press('v');
    await expect(runningTitle(page)).toContainText('Right report');

    await notice(page, 'Started Right report')
        .getByRole('button', { name: 'Undo' })
        .click();
    await expect(page.getByTestId('task-input')).toBeVisible();
    await saved(page);
    await page.reload();
    await expect(page.getByTestId('task-input')).toBeVisible();
});

test('the app icon opens Stint listening', async ({ page, context }) => {
    await context.grantPermissions(['microphone']);
    await hears(page, 'call the dentist');
    await page.goto('/?voice=1');
    await expect(runningTitle(page)).toContainText('Call the dentist');
    await expect(page).toHaveURL(/\/$/);
});

test('cancelling the microphone starts nothing', async ({ page }) => {
    await page.goto('/');
    await microphone(page).click();
    await page.getByTestId('voice-cancel').click();
    await expect(page.getByTestId('task-input')).toBeVisible();
    await expect(page.locator('[data-painted="false"]')).toBeVisible();
});
