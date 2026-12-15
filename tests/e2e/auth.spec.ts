import { expect, logIn, test } from './fixtures';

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
    await page.getByTestId('log-out').click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/history');
    await expect(page).toHaveURL(/\/login$/);
});
