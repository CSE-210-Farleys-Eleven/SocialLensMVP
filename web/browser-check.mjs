import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
page.setDefaultTimeout(7000);
const errors = [];
const external = [];
const url = process.env.SOCIALLENS_PREVIEW_URL ?? 'http://127.0.0.1:4173';
page.on('pageerror', error => errors.push(error.message));
await page.route('**/*', route => {
  if (new URL(route.request().url()).origin === new URL(url).origin) return route.continue();
  external.push(route.request().url());
  return route.abort();
});
const run = process.argv[2];
if (run && !/^[a-z0-9-]+$/.test(run)) throw new Error('Use a simple screenshot run name');
const artifacts = new URL(run ? './artifacts/' + run + '/' : './artifacts/', import.meta.url);
await mkdir(artifacts, { recursive: true });
const heading = page.locator('h1');
const click = name => page.getByRole('button', { name, exact: true }).click();
const guide = page.locator('.account-guide');
const chooseReport = name => guide.getByRole('button', { name, exact: true }).click();
const nav = page.getByRole('navigation');
const selectReport = name => nav.getByRole('button', { name, exact: true }).click();
const ready = async (handle) => {
  await page.getByRole('main').getByRole('heading', { name: handle, exact: true }).waitFor();
  assert.equal(await page.getByText('SYNTHETIC DEMO', { exact: true }).count(), 1);
};
try {
  await page.goto(url);
  const siteNav = page.getByRole('navigation', { name: 'SocialLens website' });
  for (const name of ['Research', 'Weekly Blog', 'Team']) {
    const link = siteNav.getByRole('link', { name, exact: true });
    await link.click();
    await page.getByRole('heading', { name, level: 1, exact: true }).waitFor();
    assert.equal(await link.getAttribute('aria-current'), 'page');
  }
  assert.equal(await page.locator('.site-team li').count(), 7);
  await siteNav.getByRole('link', { name: 'Product', exact: true }).click();
  await page.getByRole('heading', { name: /Your Bluesky in focus/ }).waitFor();
  await page.getByRole('button', { name: 'Continue with Bluesky' }).waitFor();
  assert.ok(await page.getByRole('heading', { name: /Your Bluesky in focus/ }).isVisible());
  const sky = () => page.locator('.brighter').evaluate(el => {
    const style = getComputedStyle(el, '::before');
    return { background: style.backgroundImage, name: style.animationName, state: style.animationPlayState };
  });
  const moving = await sky();
  assert.match(moving.background, /brighter-sky.*\.jpg/);
  assert.equal(moving.name, 'brighter-cloud-drift');
  assert.equal(moving.state, 'running');
  await click('Pause sky motion');
  assert.equal((await sky()).state, 'paused');
  await click('Resume sky motion');
  assert.equal((await sky()).state, 'running');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal((await sky()).name, 'none');
  assert.equal(await page.getByRole('button', { name: 'Pause sky motion' }).isVisible(), false);
  await page.screenshot({ path: fileURLToPath(new URL('start-desktop.png', artifacts)), animations: 'disabled' });
  const scenarioMenu = page.getByText('Choose a demo scenario', { exact: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1100 });
    const layout = async () => [
      await page.locator('.product-preview').boundingBox(),
      await page.locator('.brighter-start').boundingBox(),
    ];
    const before = await layout();
    await scenarioMenu.click();
    assert.deepEqual(await layout(), before);
    await scenarioMenu.click();
    assert.deepEqual(await layout(), before);
  }
  await page.setViewportSize({ width: 1440, height: 1100 });
  await click('Try the demo');
  await ready('complete.fixture.test');
  await page.getByRole('heading', { name: 'Explore your account', exact: true }).waitFor();
  const reports = guide.getByRole('list', { name: 'Reports' });
  assert.equal(await reports.getByRole('button').count(), 4);
  for (const label of ['Overview', 'What’s public', 'Engagement', 'Accounts']) {
    assert.ok(await reports.getByRole('button', { name: label, exact: true }).isVisible());
  }
  assert.equal(await page.getByRole('combobox', { name: 'Report design', exact: true }).count(), 0);
  const photos = nav.locator('.gallery-menu img');
  assert.equal(await photos.count(), 6);
  await photos.evaluateAll(images => Promise.all(images.map(image => image.decode())));
  assert.ok(await photos.evaluateAll(images => images.every(image =>
    image.clientWidth > 0 && image.clientWidth === image.clientHeight)));
  assert.equal(await nav.locator('.gallery-menu [aria-current="page"]').count(), 1);
  await page.screenshot({ path: fileURLToPath(new URL('account-guide.png', artifacts)), animations: 'disabled' });
  await chooseReport('What’s public');
  await page.getByRole('heading', { name: 'Public identity', exact: true }).waitFor();
  assert.equal(await page.getByRole('complementary', { name: 'Related reports' }).count(), 0);
  await click('Explore');
  await chooseReport('Activity');
  await page.getByRole('heading', { name: 'Activity', level: 1, exact: true }).waitFor();
  await page.getByText('View chart data', { exact: true }).click();
  assert.equal(await page.getByRole('cell', { name: 'Unknown', exact: true }).count(), 0);
  assert.ok(await page.getByRole('cell', { name: '2', exact: true }).count());
  const chartData = page.locator('.chart-data');
  assert.equal(await chartData.getByRole('row').count(), 15);
  const latestDays = await chartData.getByRole('status').textContent();
  await click('Older dates');
  assert.notEqual(await chartData.getByRole('status').textContent(), latestDays);
  assert.ok(await chartData.getByRole('row').count() <= 15);
  await click('Newer dates');
  assert.equal(await chartData.getByRole('status').textContent(), latestDays);
  await click('Explore');
  await chooseReport('What’s public');
  await page.getByRole('heading', { name: 'Public identity', exact: true }).waitFor();
  assert.match(await page.getByRole('main').innerText(), /Account created\s+2024-02-01 09:00 UTC/);
  assert.match(await page.getByRole('main').innerText(), /Past handles\s+old-complete\.fixture\.test/);
  await click('Explore');
  await chooseReport('Accounts');
  assert.match(await page.getByRole('main').innerText(), /All 8 kinds of records were read completely/);
  await selectReport('Overview');

  const desktopPages = [
    ['Overview', 'Overview', 'overview', /1,181 public records/],
    ['What’s public', 'What’s public about you', 'privacy', /Public records/i],
    ['Activity', 'Activity', 'activity', /Posting summary|Posts and replies/i],
    ['Engagement', 'Engagement', 'engagement', /60 of 60 posts read had a known like count/],
    ['Accounts', 'Accounts and what was read', 'accounts', /All 8 kinds of records were read completely/],
  ];
  for (const [label, title, id, evidence] of desktopPages) {
    await nav.getByRole('button', { name: label, exact: true }).click();
    await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor();
    await ready('complete.fixture.test');
    assert.equal(await page.locator('.dashboard-scene').getAttribute('data-landscape'), id);
    assert.equal(await nav.locator('[aria-current="page"]').getAttribute('data-landscape'), id);
    assert.match(await page.getByRole('main').innerText(), evidence);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: fileURLToPath(new URL('brighter-' + id + '.png', artifacts)), animations: 'disabled' });
  }
  await selectReport('Engagement');
  assert.equal(await page.getByRole('heading', { name: 'Metrics not shown', exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: /See which metrics are not shown/ }).count(), 0);
  await click('Explore');
  await chooseReport('Accounts');
  await page.getByRole('heading', { name: 'Metrics not shown', exact: true }).waitFor();
  await page.getByText('View excluded metrics', { exact: true }).click();
  assert.ok(await page.getByRole('columnheader', { name: 'What it would require' }).isVisible());
  const accountReadHeader = page.locator('.account-read-header');
  assert.ok(await accountReadHeader.getByRole('heading', { name: 'complete.fixture.test', exact: true }).isVisible());
  assert.match(await accountReadHeader.locator('code').innerText(), /^did:plc:fixture/);
  const readingHeading = page.getByRole('heading', { level: 1, name: 'Reading your public data', exact: true });
  await accountReadHeader.getByRole('button', { name: 'Read again', exact: true }).press('Enter');
  await expect(readingHeading).toBeFocused();
  await ready('complete.fixture.test');
  await expect(heading).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const workspaceScenario = page.getByRole('combobox', { name: 'Demo scenario', exact: true });
  await workspaceScenario.focus();
  await workspaceScenario.selectOption('partial');
  assert.equal(await workspaceScenario.inputValue(), 'partial');
  assert.ok(await workspaceScenario.evaluate(select => select === document.activeElement));
  assert.equal(await page.getByRole('main').getByRole('heading', { name: 'complete.fixture.test', exact: true }).count(), 0);
  await ready('partial.fixture.test');
  await page.getByRole('heading', { name: 'Accounts and what was read', exact: true }).waitFor();
  assert.ok(await workspaceScenario.evaluate(select => select === document.activeElement));
  assert.match(await page.getByRole('main').innerText(), /5 of 8 kinds of records were read completely/);
  assert.doesNotMatch(await page.getByRole('main').innerText(), /complete\.fixture\.test|All 8 kinds of records/);
  await workspaceScenario.selectOption('empty');
  await ready('empty.fixture.test');
  await page.getByRole('heading', { name: 'Accounts and what was read', exact: true }).waitFor();
  assert.match(await page.getByRole('main').innerText(), /All 5 kinds of records were read completely/);

  await page.locator('.masthead button').click();
  await page.getByText('Choose a demo scenario', { exact: true }).click();
  await click('A partly read account');
  await page.getByRole('button', { name: 'Cancel', exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Read cancelled', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Read again', exact: true }).press('Enter');
  await expect(readingHeading).toBeFocused();
  await ready('partial.fixture.test');
  await expect(heading).toBeFocused();
  await chooseReport('Activity');
  await page.getByRole('heading', { name: 'Activity', level: 1, exact: true }).waitFor();
  await click('Explore');
  await chooseReport('What’s public');
  await page.getByRole('heading', { name: 'Public identity', exact: true }).waitFor();
  assert.match(await page.getByRole('main').innerText(), /Account created\s+Unknown/);
  assert.match(await page.getByRole('main').innerText(), /Past handles\s+Unknown/);
  await click('Explore');
  await chooseReport('Accounts');
  await page.getByRole('heading', { name: 'Read coverage', exact: true }).waitFor();
  await selectReport('Overview');
  assert.match(await page.getByRole('main').innerText(), /At least 2,445 public records/);
  await selectReport('Activity');
  await page.getByText('View chart data', { exact: true }).click();
  assert.ok(await page.getByRole('cell', { name: 'Unknown', exact: true }).count());
  await page.setViewportSize({ width: 390, height: 900 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.screenshot({ path: fileURLToPath(new URL("activity-mobile.png", artifacts)) });

  await page.locator('.masthead button').click();
  await page.getByText('Choose a demo scenario', { exact: true }).click();
  await click('An empty account');
  await ready('empty.fixture.test');
  await selectReport('Overview');
  assert.match(await page.getByRole('main').innerText(), /No public records yet/);
  await selectReport('Activity');
  assert.equal(await page.getByText(/No posts: every post record was read/).isVisible(), true);
  await selectReport('Engagement');
  assert.ok(await page.getByText('No posts', { exact: true }).count());

  await page.locator('.masthead button').click();
  await page.getByText('Choose a demo scenario', { exact: true }).click();
  await click('Two accounts');
  await ready('alex.fixture.test');
  const switcher = page.getByLabel('Account', { exact: true });
  await switcher.selectOption({ index: 1 });
  await ready('alex-work.fixture.test');
  assert.doesNotMatch(await page.getByRole('main').innerText(), /(^|\s)alex\.fixture\.test(?=\s|$)/);
  await selectReport('Engagement');
  assert.match(await page.getByRole('main').innerText(), /The calculation did not finish/);
  await switcher.selectOption({ index: 0 });
  await ready('alex.fixture.test');
  assert.doesNotMatch(await page.getByRole('main').innerText(), /alex-work\.fixture\.test|The calculation did not finish/);
  const timings = [];
  await page.setViewportSize({ width: 1440, height: 1100 });
  for (let i = 0; i < 5; i++) {
    await selectReport('Accounts');
    const elapsed = await page.evaluate(async () => {
      const overview = [...document.querySelectorAll('nav button')].find(b => b.textContent === 'Overview');
      const start = performance.now();
      overview.click();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (document.querySelector('nav [aria-current="page"]') !== overview) throw new Error('Overview did not render');
      return performance.now() - start;
    });
    timings.push(elapsed);
  }
  console.log('Overview warm render median of five: ' + timings.sort((a, b) => a - b)[2].toFixed(1) + ' ms (standard demo)');
  await page.locator('.masthead button').click();
  await page.getByText('Choose a demo scenario', { exact: true }).click();
  await click('Investigate Harbor Signal');
  await ready('harbor-signal.fixture.test');
  await page.screenshot({ path: fileURLToPath(new URL('harbor-signal-explore.png', artifacts)), animations: 'disabled' });
  await selectReport('Overview');
  assert.match(await page.getByRole('main').innerText(), /At least .* public records/);
  await selectReport('What’s public');
  assert.match(await page.getByRole('main').innerText(), /harbor-dispatch\.fixture\.test/);
  assert.match(await page.getByRole('main').innerText(), /WhiteWind/);
  await selectReport('Activity');
  await page.getByText('View chart data', { exact: true }).click();
  const eventDay = page.getByRole('row').filter({ hasText: '2026-11-27' });
  assert.ok(await eventDay.getByRole('cell', { name: '48', exact: true }).isVisible());
  await selectReport('Engagement');
  assert.match(await page.getByRole('main').innerText(), /18,920/);
  await selectReport('Accounts');
  const problems = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Problems', exact: true }) });
  assert.match(await page.getByRole('main').innerText(), /Leaflet|pub\.leaflet/);
  assert.match(await problems.innerText(), /reached its record reading limit/);
  assert.match(await problems.innerText(), /missing interaction counts/);

  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log('PASS: Gallery photo navigation, full and partial history, workspace scenario switching, five pages, cancel/retry, account isolation, sky pause/reduced motion, narrow layout and screenshots.');
} finally {
  await browser.close();
}
