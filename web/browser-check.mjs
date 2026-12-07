import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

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
  assert.equal(await page.getByRole('button', { name: 'Continue with Bluesky' }).isDisabled(), true);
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
  await page.screenshot({ path: fileURLToPath(new URL('account-guide.png', artifacts)), animations: 'disabled' });
  await click('Explore what’s public →');
  const trail = page.getByRole('complementary', { name: 'Related reports' });
  assert.match(await trail.innerText(), /cannot check passwords/);
  await trail.getByRole('button', { name: 'Read coverage →' }).click();
  await page.getByRole('heading', { name: 'Accounts and what was read', exact: true }).waitFor();
  await click('Explore');
  await click('Explore my account history →');
  await page.getByRole('heading', { name: 'Activity', level: 1, exact: true }).waitFor();
  assert.match(await trail.innerText(), /Account history/);
  assert.equal(await trail.locator('[aria-current="step"]').textContent(), 'Posting history →');
  await page.getByText('View chart data', { exact: true }).click();
  assert.equal(await page.getByRole('cell', { name: 'Unknown', exact: true }).count(), 0);
  assert.ok(await page.getByRole('cell', { name: '2', exact: true }).count());
  await click('See account creation and past handles →');
  await page.getByRole('heading', { name: 'Public identity', exact: true }).waitFor();
  assert.equal(await trail.locator('[aria-current="step"]').textContent(), 'Public identity and records →');
  assert.match(await page.getByRole('main').innerText(), /Account created\s+2024-02-01 09:00 UTC/);
  assert.match(await page.getByRole('main').innerText(), /Past handles\s+old-complete\.fixture\.test/);
  await click('Check what was read →');
  assert.equal(await trail.locator('[aria-current="step"]').textContent(), 'Read coverage →');
  assert.match(await page.getByRole('main').innerText(), /All 8 kinds of records were read completely/);
  await click('Overview');
  assert.equal(await page.getByRole('combobox', { name: 'Style' }).count(), 0);

  const nav = page.getByRole('navigation');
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
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const workspaceScenario = page.getByRole('combobox', { name: 'Demo scenario', exact: true });
  await workspaceScenario.selectOption('partial');
  assert.equal(await page.getByRole('main').getByRole('heading', { name: 'complete.fixture.test', exact: true }).count(), 0);
  await ready('partial.fixture.test');
  await page.getByRole('heading', { name: 'Accounts and what was read', exact: true }).waitFor();
  assert.match(await page.getByRole('main').innerText(), /5 of 8 kinds of records were read completely/);
  assert.doesNotMatch(await page.getByRole('main').innerText(), /complete\.fixture\.test|All 8 kinds of records/);
  await workspaceScenario.selectOption('empty');
  await ready('empty.fixture.test');
  await page.getByRole('heading', { name: 'Accounts and what was read', exact: true }).waitFor();
  assert.match(await page.getByRole('main').innerText(), /All 5 kinds of records were read completely/);

  await page.locator('.masthead button').click();
  await page.getByText('Choose a demo scenario', { exact: true }).click();
  await click('A partly read account');
  await click('Cancel');
  assert.equal(await heading.textContent(), 'Read cancelled');
  await click('Read again');
  await ready('partial.fixture.test');
  await click('Explore my account history →');
  await page.getByRole('heading', { name: 'Activity', level: 1, exact: true }).waitFor();
  assert.match(await trail.innerText(), /Missing dates can remain unknown/);
  assert.equal(await trail.locator('[aria-current="step"]').textContent(), 'Posting history →');
  await trail.getByRole('button', { name: 'Public identity and records →' }).click();
  assert.equal(await page.locator('main article section h3').first().textContent(), 'Public identity');
  assert.match(await page.getByRole('main').innerText(), /Account created\s+Unknown/);
  assert.match(await page.getByRole('main').innerText(), /Past handles\s+Unknown/);
  await trail.getByRole('button', { name: 'Read coverage →' }).click();
  await page.getByRole('heading', { name: 'Read coverage', exact: true }).waitFor();
  await click('Overview');
  assert.match(await page.getByRole('main').innerText(), /At least 2,445 public records/);
  await click('Activity');
  await page.getByText('View chart data', { exact: true }).click();
  assert.ok(await page.getByRole('cell', { name: 'Unknown', exact: true }).count());
  await page.setViewportSize({ width: 390, height: 900 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.screenshot({ path: fileURLToPath(new URL("activity-mobile.png", artifacts)) });

  await page.locator('.masthead button').click();
  await page.getByText('Choose a demo scenario', { exact: true }).click();
  await click('An empty account');
  await ready('empty.fixture.test');
  await click('Overview');
  assert.match(await page.getByRole('main').innerText(), /No public records yet/);
  await click('Activity');
  assert.equal(await page.getByText(/No posts: every post record was read/).isVisible(), true);
  await click('Engagement');
  assert.ok(await page.getByText('No posts', { exact: true }).count());

  await page.locator('.masthead button').click();
  await page.getByText('Choose a demo scenario', { exact: true }).click();
  await click('Two accounts');
  await ready('alex.fixture.test');
  const switcher = page.getByLabel('Account', { exact: true });
  await switcher.selectOption({ index: 1 });
  await ready('alex-work.fixture.test');
  assert.doesNotMatch(await page.getByRole('main').innerText(), /(^|\s)alex\.fixture\.test(?=\s|$)/);
  await click('Engagement');
  assert.match(await page.getByRole('main').innerText(), /The calculation did not finish/);
  await switcher.selectOption({ index: 0 });
  await ready('alex.fixture.test');
  assert.doesNotMatch(await page.getByRole('main').innerText(), /alex-work\.fixture\.test|The calculation did not finish/);
  const timings = [];
  await page.setViewportSize({ width: 1440, height: 1100 });
  for (let i = 0; i < 5; i++) {
    await click('Accounts');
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
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log('PASS: full and partial history, workspace scenario switching, five pages, cancel/retry, account isolation, sky pause/reduced motion, narrow layout and screenshots.');
} finally {
  await browser.close();
}
