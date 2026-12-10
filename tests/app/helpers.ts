// Shared steps for the whole-app browser tests. Tests act as a user would: by label, role and
// visible text. The fake accounts are the specs in tests/support/accounts.ts.
import { expect, type Page } from '@playwright/test';

export const PAGES = ['Overview', 'What’s public', 'Activity', 'Engagement', 'Accounts'] as const;
export type PageName = (typeof PAGES)[number];

/** Open the test entry for a fake account. `latency` is the delay per network request, in ms. */
export async function open(page: Page, account: string, opts: { latency?: number } = {}): Promise<void> {
  const query = new URLSearchParams({ account, ...(opts.latency ? { latency: String(opts.latency) } : {}) });
  await page.goto(`/test.html?${query}`);
  await expect(page.getByLabel('Your Bluesky handle')).toBeVisible();
}

/** Type a handle and go through the (fake) sign-in server and back. */
export async function signIn(page: Page, handle: string): Promise<void> {
  await page.getByLabel('Your Bluesky handle').fill(handle);
  await page.getByRole('button', { name: /Continue with Bluesky/ }).click();
  await page.waitForURL(/returned=/);
}

/** The read finished and the workspace is showing. */
export async function readFinished(page: Page): Promise<void> {
  await expect(page.getByRole('navigation', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 }).first()).not.toHaveText(/Reading|Loading/, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Cancel' })).toHaveCount(0, { timeout: 30_000 });
}

export async function goTo(page: Page, name: PageName): Promise<void> {
  await page.getByRole('navigation', { name: 'Dashboard' }).getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Dashboard' }).getByRole('button', { name, exact: true })).toHaveAttribute('aria-current', 'page');
}

/** The report area's text. */
export const report = (page: Page) => page.locator('#report');
