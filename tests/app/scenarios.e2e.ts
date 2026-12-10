// Behaviour of the whole app when things are missing, failing, cancelled or ending. Each test
// signs a fake account in through the real sign-in path and checks what the pages say.
import { expect, test, type Page } from '@playwright/test';
import { goTo, open, readFinished, report, signIn } from './helpers';

const ALICE = 'alice.fixture.test';

async function signedIn(page: Page, account: string, handle = ALICE, opts: { latency?: number } = {}) {
  await open(page, account, opts);
  await signIn(page, handle);
}

test.describe('an empty account', () => {
  test('says there is nothing yet, with no error', async ({ page }) => {
    await signedIn(page, 'empty');
    await readFinished(page);
    await goTo(page, 'Overview');
    await expect(report(page)).toContainText('No public records yet');
    await goTo(page, 'Accounts');
    await expect(report(page)).toContainText('There were no records to read.');
    await expect(report(page)).toContainText('No problems were reported.');
  });
});

for (const account of ['countsDown', 'rateLimited']) {
  test.describe(`the public index is unavailable (${account})`, () => {
    test('posts are shown; every engagement number is Unknown, never zero; the problem is listed', async ({ page }) => {
      await signedIn(page, account);
      await readFinished(page);

      await goTo(page, 'Overview');
      await expect(report(page)).toContainText('60 posts and replies');

      await goTo(page, 'Engagement');
      await expect(report(page)).toContainText('0 of 60 posts read had a known like count');
      await expect(report(page)).toContainText('This could not be read. Try "Read again" on the Accounts page.');
      // No engagement figure is drawn as a bare zero.
      const cells = await report(page).locator('strong, td, dd, .result').allInnerTexts();
      expect(cells.filter((t) => t.trim() === '0')).toEqual([]);

      await goTo(page, 'Accounts');
      await expect(report(page)).not.toContainText('No problems were reported.');
    });
  });
}

test.describe('the account’s data server is down', () => {
  test('shows the read as failed, keeps nothing, and offers to try again', async ({ page }) => {
    await signedIn(page, 'serverDown');
    await expect(page.getByRole('heading', { name: 'The read did not finish' })).toBeVisible();
    await expect(report(page)).toContainText('Nothing was kept from this attempt.');
    await expect(report(page)).not.toContainText('posts and replies');

    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'The read did not finish' })).toBeVisible();
  });
});

test.describe('cancelling a read', () => {
  test('Cancel stops the read and keeps nothing; Read again finishes it', async ({ page }) => {
    await signedIn(page, 'typical', ALICE, { latency: 400 });
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('heading', { name: 'Read cancelled' })).toBeVisible();
    await expect(report(page)).toContainText('Read cancelled. Nothing was kept.');

    // Nothing arrives late from the cancelled read.
    const requestsAtCancel = await page.evaluate(() => (window as never as { sociallensTest: { network: { calls: string[]; authCalls: string[] } } }).sociallensTest.network.calls.length);
    await page.waitForTimeout(1500);
    await expect(page.getByRole('heading', { name: 'Read cancelled' })).toBeVisible();
    const requestsLater = await page.evaluate(() => (window as never as { sociallensTest: { network: { calls: string[] } } }).sociallensTest.network.calls.length);
    expect(requestsLater).toBe(requestsAtCancel);

    await page.getByRole('button', { name: 'Read again' }).click();
    await readFinished(page);
    await goTo(page, 'Overview');
    await expect(report(page)).toContainText('60 posts and replies');
  });
});

test.describe('a session that ends during a read', () => {
  test('the account disappears and the late result is never shown', async ({ page }) => {
    await signedIn(page, 'typical', ALICE, { latency: 400 });
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();

    // The session is revoked elsewhere (another tab, or the server) while the read is running.
    await page.evaluate(() => {
      const app = (window as never as { sociallensTest: { store: { getState(): { activeDid: string } }; endSession(did: string): void } }).sociallensTest;
      app.endSession(app.store.getState().activeDid);
    });

    await expect(page.getByLabel('Your Bluesky handle')).toBeVisible();
    await page.waitForTimeout(2500); // longer than the read would have taken
    await expect(page.getByLabel('Your Bluesky handle')).toBeVisible();
    await expect(page.getByText('60 posts and replies')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Dashboard' })).toHaveCount(0);
  });
});

test.describe('two accounts', () => {
  test('each is read on its own and the switcher moves between them', async ({ page }) => {
    await signedIn(page, 'twoAccounts', 'bob.fixture.test');
    await readFinished(page);
    await goTo(page, 'Overview');
    await expect(report(page)).toContainText('25 posts and replies');

    // The page has no "add another account" control yet (recorded as a UI gap), so the second
    // sign-in is started through the app's own action; the return path is the real one.
    await page.evaluate(() => void (window as never as { sociallensTest: { actions: { signIn(h: string): Promise<void> } } }).sociallensTest.actions.signIn('carol.fixture.test'));
    await page.waitForURL(/returned=2/);
    await readFinished(page);

    const switcher = page.getByLabel('Account', { exact: true });
    await expect(switcher.locator('option')).toHaveText(['bob.fixture.test', 'carol.fixture.test']);

    await switcher.selectOption({ label: 'carol.fixture.test' });
    await readFinished(page);
    await goTo(page, 'Overview');
    await expect(report(page)).toContainText('40 posts and replies');
    await expect(report(page)).not.toContainText('25 posts and replies');

    await switcher.selectOption({ label: 'bob.fixture.test' });
    await goTo(page, 'Overview');
    await expect(report(page)).toContainText('25 posts and replies');

    // Signing out of one leaves the other.
    await page.getByRole('banner').getByRole('button', { name: 'Sign out' }).click();
    await readFinished(page);
    await goTo(page, 'Overview');
    await expect(report(page)).toContainText('40 posts and replies');
  });
});
