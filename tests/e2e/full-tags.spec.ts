import {
    addStint,
    expect,
    logIn,
    notice,
    runningTitle,
    startByTyping,
    test,
} from './fixtures';

// An account of its own: it has 300 tags, the most there is room for.
test.use({ storageState: { cookies: [], origins: [] } });

test('with 300 tags, a new one is left out and the app says so', async ({
    page,
}) => {
    await logIn(page, 'full@example.com');
    await startByTyping(page, 'water the plants #balcony');
    await expect(
        notice(page, 'You have 300 tags already, so balcony wasn’t added.'),
    ).toBeVisible();
    await expect(runningTitle(page)).toContainText('Water the plants');

    await addStint(page, {
        title: 'Prune the roses',
        minutesAgo: 90,
        minutes: 30,
    });
    await page.goto('/history');
    await page
        .getByTestId('stint-row')
        .filter({ hasText: 'Prune the roses' })
        .click();
    await page.getByTestId('editor-tag-input').fill('garden');
    await page.getByTestId('editor-tag-input').press('Enter');
    await page.getByTestId('editor-save').click();
    await expect(
        notice(page, 'You have 300 tags already, so garden wasn’t added.'),
    ).toBeVisible();
    await expect(
        page.getByTestId('stint-row').filter({ hasText: 'Prune the roses' }),
    ).not.toContainText('garden');
});
