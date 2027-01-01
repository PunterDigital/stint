import { confirmPassword, expect, logIn, test } from './fixtures';

// Log-ins are limited to five a minute per account: the one that logs out uses its own account.
test.use({ storageState: { cookies: [], origins: [] } });

test('a visitor gets the log-in page, with no way to sign up', async ({
    page,
}) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(
        page.getByRole('heading', { name: 'Say it, start it.' }),
    ).toBeVisible();
    await expect(page.getByTestId('sign-up-link')).toHaveCount(0);

    await page.getByLabel('Email address').fill('nobody@example.com');
    await page.getByLabel('Password', { exact: true }).fill('not-it');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(
        page.getByRole('alert').filter({ hasText: 'credentials' }),
    ).toBeVisible();
});

test('logging out closes the app behind you', async ({ page }) => {
    await logIn(page, 'other@example.com');
    await page.goto('/settings/profile');
    // Logging out ends with a fresh load of the log-in page: going back counts from there.
    const loaded = page.waitForEvent('load');
    await page.getByTestId('log-out').click();
    await loaded;
    await expect(page).toHaveURL(/\/login$/);

    // The log-in page comes up. The address can still be the old one, until the next load.
    await page.goBack();
    await expect(
        page.getByRole('heading', { name: 'Say it, start it.' }),
    ).toBeVisible();
    await expect(page.getByTestId('log-out')).toHaveCount(0);
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/history');
    await expect(page).toHaveURL(/\/login$/);
});

test('the widgets page asks who you are, once', async ({ page }) => {
    await logIn(page, 'other@example.com');
    await confirmPassword(page);
    await page.goto('/settings/security');
    await expect(page).toHaveURL(/\/settings\/security$/);
});

test('deleting the account closes the app behind you', async ({ page }) => {
    await logIn(page, 'leaving@example.com');
    await page.goto('/settings/profile');
    await page.getByTestId('delete-user-button').click();
    await page.getByLabel('Password', { exact: true }).fill('password');
    await page.getByTestId('confirm-delete-user-button').click();
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel('Email address').fill('leaving@example.com');
    await page.getByLabel('Password', { exact: true }).fill('password');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(
        page.getByRole('alert').filter({ hasText: 'credentials' }),
    ).toBeVisible();
});
