import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { goTo, open, readFinished, report, signIn } from './helpers';

const HANDLE = 'alice.fixture.test';

test.describe('a typical account, end to end', () => {
  test('sign in, read, see every page, sign out', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // Console errors, except the browser's own note about a failed resource: those are listed by address below.
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });

    await open(page, 'typical');
    await signIn(page, HANDLE);
    await readFinished(page);

    // The one-time sign-in parameters are gone from the address.
    expect(new URL(page.url()).hash).toBe('');
    // A live account, clearly not the demo.
    await expect(page.getByText('YOUR ACCOUNT', { exact: true })).toBeVisible();
    await expect(page.getByText('SYNTHETIC DEMO')).toHaveCount(0);
    await expect(page.getByText(HANDLE).first()).toBeVisible();

    await goTo(page, 'Overview');
    await expect(report(page)).toContainText('136 public records');
    await expect(report(page)).toContainText('60 posts and replies');

    await goTo(page, 'What’s public');
    await expect(report(page)).toContainText('Your repository has public records of 7 kinds.');
    await expect(report(page)).toContainText('alice-old.fixture.test');

    await goTo(page, 'Activity');
    await expect(report(page)).toContainText('Posts published');
    await expect(report(page)).toContainText('51');

    // Engagement numbers come from analytics, which runs in a Worker in this production-mode build.
    await goTo(page, 'Engagement');
    await expect(report(page)).toContainText('1,268');
    await expect(report(page)).toContainText('60 of 60 posts read had a known like count');

    await goTo(page, 'Accounts');
    await expect(report(page)).toContainText('No problems were reported.');
    await expect(report(page)).toContainText('Not read'); // the app SocialLens does not analyse

    await page.getByRole('banner').getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByLabel('Your Bluesky handle')).toBeVisible();
    await expect(page.getByText('60 posts and replies')).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem('sociallens-test:sessions'))).toBe('[]');

    expect(errors).toEqual([]);
  });

  test('a reload keeps the account signed in and reads again', async ({ page }) => {
    await open(page, 'typical');
    await signIn(page, HANDLE);
    await readFinished(page);
    await page.reload();
    await readFinished(page);
    await goTo(page, 'Overview');
    await expect(report(page)).toContainText('60 posts and replies');
  });

  test('the demo still works beside live sign-in, and is marked synthetic', async ({ page }) => {
    await open(page, 'typical');
    await page.getByRole('button', { name: 'Try the demo' }).click();
    await expect(page.getByText('SYNTHETIC DEMO')).toBeVisible();
    await page.getByRole('banner').getByRole('button', { name: 'Leave demo' }).click();
    await expect(page.getByLabel('Your Bluesky handle')).toBeVisible();
  });
});

test.describe('what ships', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : [path];
    });
  const containing = (dir: string, text: string) => files(dir).filter((f) => /\.(js|html|css)$/.test(f) && readFileSync(f, 'utf8').includes(text));

  test('the production bundle contains no test entry, fake network or fixture accounts', () => {
    expect(containing('web/dist', 'SOCIALLENS_TEST_ENTRY_DO_NOT_SHIP')).toEqual([]);
    expect(containing('web/dist', 'sociallensTest')).toEqual([]);
    expect(files('web/dist').some((f) => f.endsWith('test.html'))).toBe(false);
    // Sanity: the same search does find it in the test build, so the check above is not vacuous.
    expect(containing('web/dist-e2e', 'SOCIALLENS_TEST_ENTRY_DO_NOT_SHIP').length).toBeGreaterThan(0);
  });

  test('the production bundle carries the analytics Worker as its own file', () => {
    expect(files('web/dist').some((f) => /worker-.*\.js$/.test(f))).toBe(true);
  });
});
