import { test as setup } from '@playwright/test';
import { confirmPassword, logIn, SIGNED_IN } from './fixtures';

setup('log in', async ({ page }) => {
    await logIn(page, 'e2e@example.com');
    await confirmPassword(page);
    await page.context().storageState({ path: SIGNED_IN });
});
