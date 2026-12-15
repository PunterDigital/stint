import {
    addStint,
    expect,
    notice,
    runningTitle,
    saved,
    startByTyping,
    test,
} from './fixtures';

test('a stopped stint is in the history', async ({ page }) => {
    await page.goto('/');
    await startByTyping(page, 'tidy my desk #admin');
    await page.getByTestId('stop').click();
    await page
        .getByRole('navigation', { name: 'Main' })
        .filter({ visible: true })
        .getByRole('link', { name: 'History' })
        .click();

    const row = page
        .getByTestId('stint-row')
        .filter({ hasText: 'Tidy my desk' });
    await expect(row).toContainText('admin');
    await expect(row).toContainText('under 1 min');
});

test('a stint can be edited', async ({ page }) => {
    await addStint(page, {
        title: 'Proofread the text',
        minutesAgo: 120,
        minutes: 60,
    });
    await page.goto('/history');
    await page
        .getByTestId('stint-row')
        .filter({ hasText: 'Proofread the text' })
        .click();

    await page.getByTestId('editor-title').fill('Proofread the article');
    await page.getByTestId('editor-tag-input').fill('client-work');
    await page.getByTestId('editor-tag-input').press('Enter');
    await page.getByTestId('editor-box').fill('45');
    await page.getByTestId('editor-save').click();
    await expect(page.getByTestId('stint-editor')).toHaveCount(0);

    await saved(page);
    await page.reload();
    const row = page
        .getByTestId('stint-row')
        .filter({ hasText: 'Proofread the article' });
    await expect(row).toContainText('client-work');
    await expect(row).toContainText('1 h');
});

test('a stint without a title is refused', async ({ page }) => {
    await addStint(page, {
        title: 'Nameless soon',
        minutesAgo: 60,
        minutes: 30,
    });
    await page.goto('/history');
    await page
        .getByTestId('stint-row')
        .filter({ hasText: 'Nameless soon' })
        .click();
    await page.getByTestId('editor-title').fill('');
    await page.getByTestId('editor-save').click();
    await expect(page.getByTestId('editor-title')).toHaveAttribute(
        'aria-invalid',
        'true',
    );
    await expect(page.getByTestId('stint-editor')).toBeVisible();
});

test('a deleted stint comes back with Undo', async ({ page }) => {
    await addStint(page, {
        title: 'Phone the bank',
        minutesAgo: 90,
        minutes: 12,
    });
    await page.goto('/history');
    const row = page
        .getByTestId('stint-row')
        .filter({ hasText: 'Phone the bank' });
    await row.click();
    await page.getByTestId('editor-delete').click();
    await expect(row).toHaveCount(0);

    await notice(page, 'Deleted Phone the bank')
        .getByRole('button', { name: 'Undo' })
        .click();
    await expect(row).toBeVisible();
    await saved(page);
    await page.reload();
    await expect(row).toContainText('12 min');
});

test('the history can be filtered by tag and by words', async ({ page }) => {
    await page.goto('/history');
    await page.getByTestId('history-tag').click();
    await page.getByRole('option', { name: 'client-work' }).click();
    await expect(page).toHaveURL(/tag=client-work/);

    const rows = page.getByTestId('stint-row');
    await expect(
        rows.filter({ hasNotText: 'client-work' }).first(),
    ).toBeHidden();
    await expect(rows.first()).toContainText('client-work');

    await page.getByTestId('history-search').fill('nothing is called this');
    await expect(page.getByTestId('history-empty')).toBeVisible();
    await page.getByTestId('history-clear').click();
    await expect(
        rows.filter({ hasText: 'Reply to emails' }).first(),
    ).toBeVisible();
});

test('how long things take, and starting with a box that fits', async ({
    page,
}) => {
    await page.goto('/history');
    await page.getByRole('link', { name: 'How long things take' }).click();

    const task = page
        .getByTestId('task-row')
        .filter({ hasText: 'Reply to emails' });
    await expect(task.getByTestId('task-usual')).toContainText(/\d+ min/);
    await expect(task).toContainText(/\d+ goes/);

    await task.getByRole('button').first().click();
    await expect(page.getByTestId('task-detail')).toContainText(/A box of \d+/);
    await page.getByTestId('start-with-box').click();

    await expect(page).toHaveURL(/\/$/);
    await expect(runningTitle(page)).toContainText('Reply to emails');
    await expect(page.getByTestId('progress-status')).toContainText(/min/);
});

test('the history can be exported', async ({ page }) => {
    await page.goto('/history');
    await expect(page.getByTestId('export-csv')).toBeVisible();
    const csv = await page.request.get('/history/export');
    expect(csv.headers()['content-type']).toContain('text/csv');
    expect(await csv.text()).toContain('Reply to emails');
});
