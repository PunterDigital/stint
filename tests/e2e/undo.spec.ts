import {
    expect,
    hears,
    livesIn,
    notice,
    placeWhereItIs,
    runningTitle,
    saved,
    startByTyping,
    startedEarlier,
    test,
} from './fixtures';

const undo = { name: 'Undo' };

test('a running stint deleted in the editor comes back after another start', async ({
    page,
}) => {
    await page.goto('/');
    await startByTyping(page, 'sand the table');
    await page.getByTestId('started-earlier').click();
    await page.getByTestId('earlier-15').click();
    await runningTitle(page).click();
    await page.getByTestId('editor-delete').click();

    // Starting something else leaves this Undo alone.
    await startByTyping(page, 'paint the fence');
    await notice(page, 'Deleted Sand the table')
        .getByRole('button', undo)
        .click();
    await expect(runningTitle(page)).toContainText('Paint the fence');
    await saved(page);
    await expect(notice(page, 'couldn’t')).toHaveCount(0);

    await page.goto('/history');
    await expect(
        page.getByTestId('stint-row').filter({ hasText: 'Sand the table' }),
    ).toContainText('15 min');
    await expect(
        page.getByTestId('stint-row').filter({ hasText: 'Paint the fence' }),
    ).toHaveAttribute('data-running', 'true');
});

test('a discarded stint comes back after another start', async ({ page }) => {
    await page.goto('/');
    await startByTyping(page, 'iron the shirts');
    await page.getByTestId('started-earlier').click();
    await page.getByTestId('earlier-10').click();
    await page.getByTestId('discard').click();
    await startByTyping(page, 'fold the towels');
    await notice(page, 'Discarded Iron the shirts')
        .getByRole('button', undo)
        .click();
    await saved(page);

    await page.goto('/history');
    await expect(
        page.getByTestId('stint-row').filter({ hasText: 'Iron the shirts' }),
    ).toContainText('10 min');
});

test('Undo stays for a while and Ctrl+Z does it, until it no longer fits', async ({
    page,
}) => {
    await page.goto('/');
    await startByTyping(page, 'first job');
    await startByTyping(page, 'second job');

    // Longer than the five seconds it used to be.
    await page.waitForTimeout(7000);
    await expect(notice(page, 'Started Second job')).toBeVisible();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(runningTitle(page)).toContainText('First job');
    await expect(notice(page, 'Started Second job')).toHaveCount(0);

    // Stopping makes "Started" out of date. The empty line has the focus, and nothing to undo.
    await startByTyping(page, 'third job');
    await page.getByTestId('stop').click();
    await expect(notice(page, 'Started Third job')).toHaveCount(0);
    await expect(page.getByTestId('task-input')).toBeFocused();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(runningTitle(page)).toContainText('Third job');
});

test('Ctrl+Z in a field with text is the field’s own', async ({ page }) => {
    await page.goto('/');
    await startByTyping(page, 'read the letter');
    await page.getByTestId('stop').click();
    await expect(page.getByTestId('task-input')).toBeFocused();
    await page.keyboard.type('answer');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByTestId('task-input')).toBeVisible();
    await expect(notice(page, 'Stopped Read the letter')).toBeVisible();
});

// The one before it can be in today's list or be yesterday's, so both hours are tried whatever
// time it is here. One that began 80 minutes ago began yesterday until twenty past one.
for (const { when, hour } of [
    { when: 'around noon', hour: 12 },
    { when: 'just after midnight', hour: 0 },
]) {
    test.describe(when, () => {
        const place = placeWhereItIs(hour);
        test.use({ timezoneId: place });

        test('moving a start back moves the end of the one before it', async ({
            page,
        }) => {
            await livesIn(page, place);
            await startedEarlier(page, 'peel the potatoes', 80);
            await page.goto('/');
            await expect(runningTitle(page)).toContainText('peel the potatoes');
            await startByTyping(page, 'cook the soup');
            await page.getByTestId('started-earlier').click();
            await page.getByTestId('earlier-10').click();
            await expect(
                notice(page, 'peel the potatoes now ends at'),
            ).toBeVisible();
            await saved(page);

            const row = (title: string) =>
                page.getByTestId('stint-row').filter({ hasText: title });
            await page
                .getByRole('navigation', { name: 'Main' })
                .filter({ visible: true })
                .getByRole('link', { name: 'History' })
                .click();
            await expect(row('peel the potatoes')).toContainText('1 h 10');
            await expect(row('Cook the soup')).toContainText('10 min');

            // One Undo for both.
            await notice(page, 'peel the potatoes now ends at')
                .getByRole('button', undo)
                .click();
            await expect(row('peel the potatoes')).toContainText('1 h 20');
            await expect(row('Cook the soup')).toContainText('under 1 min');
            await saved(page);
            await page.reload();
            await expect(row('peel the potatoes')).toContainText('1 h 20');
        });
    });
}

test('the editor closes at once, and a refusal can be edited', async ({
    page,
    allowConsole,
}) => {
    allowConsole(/422/);
    await page.goto('/');
    await startByTyping(page, 'wash the car');
    await saved(page);
    await page.route('**/data/stints/*', async (route) => {
        if (route.request().method() !== 'PATCH') {
            return route.continue();
        }

        await new Promise((done) => setTimeout(done, 2000));
        await route.fulfill({
            status: 422,
            json: {
                message: 'No.',
                errors: { title: ['That title is not allowed.'] },
            },
        });
    });

    await runningTitle(page).click();
    await page.getByTestId('editor-title').fill('wash the van');
    await page.getByTestId('editor-save').click();
    await expect(page.getByTestId('stint-editor')).toHaveCount(0, {
        timeout: 1500,
    });
    await expect(runningTitle(page)).toContainText('wash the van');

    const refusal = notice(page, 'wash the van wasn’t saved');
    await expect(refusal).toContainText('That title is not allowed.');
    await expect(runningTitle(page)).toContainText('Wash the car');
    await refusal.getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByTestId('editor-title')).toHaveValue('wash the van');
    await expect(page.getByTestId('stint-editor')).toContainText(
        'That title is not allowed.',
    );
});

test('starting with a box from the history can be undone', async ({ page }) => {
    await page.goto('/');
    await startByTyping(page, 'sort the post');
    await saved(page);
    await page.goto('/history?view=tasks');
    await page
        .getByTestId('task-row')
        .filter({ hasText: 'Reply to emails' })
        .getByRole('button')
        .first()
        .click();
    await page.getByTestId('start-with-box').click();
    await expect(runningTitle(page)).toContainText('Reply to emails');
    await notice(page, 'Started Reply to emails')
        .getByRole('button', undo)
        .click();
    await expect(runningTitle(page)).toContainText('Sort the post');
});

test('voice has the same Undo', async ({ page }) => {
    await page.goto('/');
    await hears(page, 'feed the cat');
    await page.keyboard.press('Space');
    await expect(runningTitle(page)).toContainText('Feed the cat');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByTestId('task-input')).toBeFocused();
});
