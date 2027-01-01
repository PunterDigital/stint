import { expect, runningTitle, test } from './fixtures';

test('a widget token starts the timer from outside, until it is removed', async ({
    page,
    playwright,
    baseURL,
}) => {
    await page.goto('/settings/widgets');
    // The tab of the device you are on. The test browser says it is Windows.
    await expect(page.getByRole('tab', { name: 'Windows' })).toHaveAttribute(
        'aria-selected',
        'true',
    );
    await page.getByRole('tab', { name: 'iPhone' }).click();
    await expect(page.getByLabel('URL', { exact: true })).toHaveValue(
        `${baseURL}/api/start`,
    );

    const name = `Test phone ${Date.now()}`;
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByTestId('make-token').click();

    const made = page.getByTestId('new-token');
    await expect(made).toContainText('Copy it now');
    const token = await made
        .getByLabel('Token only', { exact: true })
        .inputValue();
    await expect(made.getByLabel('Header value', { exact: true })).toHaveValue(
        `Bearer ${token}`,
    );

    // The browser's own history doesn't keep it.
    await page.reload();
    await expect(
        page.getByTestId('token').filter({ hasText: name }),
    ).toHaveCount(1);
    await expect(page.getByTestId('new-token')).toHaveCount(0);

    // A widget has no cookies, only its token.
    const widget = await playwright.request.newContext({
        baseURL,
        storageState: { cookies: [], origins: [] },
        extraHTTPHeaders: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
        },
    });
    const started = await widget.post('/api/start', {
        data: { text: 'write report hashtag deep for 25 minutes' },
    });
    expect(started.status(), await started.text()).toBe(201);
    expect(((await started.json()) as { message: string }).message).toContain(
        'Started Write report, 25 min planned.',
    );

    await page.goto('/');
    await expect(runningTitle(page)).toContainText('Write report');
    await expect(
        page.getByTestId('tag-chip').filter({ hasText: 'deep' }),
    ).toBeVisible();

    const stopped = await widget.post('/api/stop');
    expect(((await stopped.json()) as { message: string }).message).toContain(
        'Stopped Write report',
    );

    // Shown once: coming back, the page only knows its name.
    await page.goto('/settings/widgets');
    await expect(page.getByTestId('new-token')).toHaveCount(0);
    await expect(
        page.getByTestId('token').filter({ hasText: name }),
    ).toContainText('Last used');

    await page.getByRole('button', { name: `Remove ${name}` }).click();
    await page.getByTestId('confirm-remove-token').click();
    await expect(
        page.getByTestId('token').filter({ hasText: name }),
    ).toHaveCount(0);
    const refused = await widget.get('/api/now');
    expect(refused.status()).toBe(401);
    await widget.dispose();
});

test('the widgets page says whether this browser can dictate', async ({
    page,
}) => {
    await page.goto('/settings/widgets');
    await expect(page.getByTestId('voice-status')).toContainText(
        /dictate|microphone/,
    );
    await page.getByRole('tab', { name: 'Android' }).click();
    await expect(
        page.getByText('Touch and hold its icon, then tap “Start by voice”'),
    ).toBeVisible();
});
