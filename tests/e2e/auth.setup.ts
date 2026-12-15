import { test as setup } from '@playwright/test';
import { logIn, SIGNED_IN } from './fixtures';

setup('log in', async ({ page }) => {
    await logIn(page, 'e2e@example.com');
    await page.context().storageState({ path: SIGNED_IN });
});
