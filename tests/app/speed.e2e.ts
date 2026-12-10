// How long the app takes, on the built app with a fixed delay added to every network request
// (a latency model: the fake network answers instantly otherwise). Targets, agreed 2026-12-09:
//   initial load (sign-in return until the report is on screen): under 8 s
//   regular operations (switch page, switch account, open chart data): under 3 s
// Each measurement is the median of RUNS. The numbers are printed and written to
// test-results/speed.json on every run; a test fails only above twice its target, because timing
// on shared CI machines varies. Real-network time can only be measured with a real account.
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { PAGES, goTo, open, readFinished, signIn } from './helpers';

const RUNS = 5;
const INITIAL_TARGET_MS = 8000;
const REGULAR_TARGET_MS = 3000;
const results: { what: string; account: string; latencyMs: number; medianMs: number; runsMs: number[]; targetMs: number; requests?: number }[] = [];

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
const handleOf = (page: Page) =>
  page.evaluate(() => (window as never as { sociallensTest: { network: { spec: { accounts: { handle: string }[] } } } }).sociallensTest.network.spec.accounts[0]!.handle);
const requestsOf = (page: Page) =>
  page.evaluate(() => {
    const n = (window as never as { sociallensTest: { network: { calls: string[]; authCalls: string[] } } }).sociallensTest.network;
    return n.calls.length + n.authCalls.length;
  });

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

for (const { account, latency } of [
  { account: 'typical', latency: 150 },
  { account: 'typical', latency: 300 },
  { account: 'large', latency: 150 },
  { account: 'large', latency: 300 },
]) {
  test(`initial load: ${account} account at ${latency} ms per request`, async ({ browser }) => {
    const runs: number[] = [];
    let requests = 0;
    for (let i = 0; i < RUNS; i++) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await open(page, account, { latency });
      const handle = await handleOf(page);
      const started = Date.now();
      await signIn(page, handle);
      await readFinished(page);
      runs.push(Date.now() - started);
      requests = await requestsOf(page);
      await context.close();
    }
    const medianMs = median(runs);
    results.push({ what: 'initial load', account, latencyMs: latency, medianMs, runsMs: runs, targetMs: INITIAL_TARGET_MS, requests });
    expect(medianMs, `median of ${runs.join(', ')} ms`).toBeLessThan(INITIAL_TARGET_MS * 2);
  });
}

test('regular operations on the large account', async ({ page }) => {
  await open(page, 'large');
  await signIn(page, await handleOf(page));
  await readFinished(page);

  for (const name of PAGES) {
    const runs: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      await goTo(page, name === 'Overview' ? 'Accounts' : 'Overview');
      const started = Date.now();
      await goTo(page, name);
      await expect(page.locator('#report .page-heading h1')).toBeVisible();
      runs.push(Date.now() - started);
    }
    results.push({ what: `open the ${name} page`, account: 'large', latencyMs: 0, medianMs: median(runs), runsMs: runs, targetMs: REGULAR_TARGET_MS });
  }

  const chart: number[] = [];
  await goTo(page, 'Activity');
  for (let i = 0; i < RUNS; i++) {
    const data = page.locator('#report details', { hasText: 'View chart data' });
    const started = Date.now();
    await data.locator('summary').click();
    await expect(data.locator('table')).toBeVisible();
    chart.push(Date.now() - started);
    await data.locator('summary').click();
  }
  results.push({ what: 'open the chart data table', account: 'large', latencyMs: 0, medianMs: median(chart), runsMs: chart, targetMs: REGULAR_TARGET_MS });

  for (const r of results.filter((x) => x.targetMs === REGULAR_TARGET_MS)) expect(r.medianMs, r.what).toBeLessThan(REGULAR_TARGET_MS * 2);
});

test('regular operations: switching between two accounts already read', async ({ page }) => {
  await open(page, 'twoAccounts');
  await signIn(page, 'bob.fixture.test');
  await readFinished(page);
  await page.evaluate(() => void (window as never as { sociallensTest: { actions: { signIn(h: string): Promise<void> } } }).sociallensTest.actions.signIn('carol.fixture.test'));
  await page.waitForURL(/returned=2/);
  await readFinished(page);
  const switcher = page.getByLabel('Account', { exact: true });
  await switcher.selectOption({ label: 'carol.fixture.test' });
  await readFinished(page);
  await switcher.selectOption({ label: 'bob.fixture.test' });
  await readFinished(page);

  const runs: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const to = i % 2 === 0 ? 'carol.fixture.test' : 'bob.fixture.test';
    const started = Date.now();
    await switcher.selectOption({ label: to });
    await expect(page.locator('#report').getByText(to).first()).toBeVisible();
    await readFinished(page);
    runs.push(Date.now() - started);
  }
  results.push({ what: 'switch account', account: 'twoAccounts', latencyMs: 0, medianMs: median(runs), runsMs: runs, targetMs: REGULAR_TARGET_MS });
  expect(median(runs)).toBeLessThan(REGULAR_TARGET_MS * 2);
});

test.afterAll(() => {
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/speed.json', JSON.stringify({ runs: RUNS, results }, null, 2));
  const rows = results.map((r) => `${r.what} | ${r.account} | ${r.latencyMs} ms/request${r.requests ? `, ${r.requests} requests` : ''} | median ${r.medianMs} ms | target ${r.targetMs} ms | ${r.medianMs < r.targetMs ? 'within' : 'OVER'}`);
  console.log(`\nSPEED (median of ${RUNS})\n` + rows.join('\n'));
});
