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
  await page.getByText('Just browsing? Try a fictional demo →', { exact: true }).click();
  await click('A fully read account');
  await ready('complete.fixture.test');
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
  await page.locator('.masthead button').click();
  await page.getByText('Just browsing? Try a fictional demo →', { exact: true }).click();
  await click('A partly read account');
  await click('Cancel');
  assert.equal(await heading.textContent(), 'Read cancelled');
  await click('Read again');
  await ready('partial.fixture.test');
  assert.match(await page.getByRole('main').innerText(), /At least 2,445 public records/);
  await click('Activity');
  await page.getByText('View chart data', { exact: true }).click();
  assert.ok(await page.getByRole('cell', { name: 'Unknown', exact: true }).count());
  await page.setViewportSize({ width: 390, height: 900 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.screenshot({ path: fileURLToPath(new URL("activity-mobile.png", artifacts)) });

  await page.locator('.masthead button').click();
  await page.getByText('Just browsing? Try a fictional demo →', { exact: true }).click();
  await click('An empty account');
  await ready('empty.fixture.test');
  assert.match(await page.getByRole('main').innerText(), /No public records yet/);
  await click('Activity');
  assert.equal(await page.getByText(/No posts: every post record was read/).isVisible(), true);
  await click('Engagement');
  assert.ok(await page.getByText('No posts', { exact: true }).count());

  await page.locator('.masthead button').click();
  await page.getByText('Just browsing? Try a fictional demo →', { exact: true }).click();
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
  console.log('PASS: fixture outcomes, five pages, cancel/retry, account isolation, sky pause/reduced motion, narrow layout and screenshots.');
} finally {
  await browser.close();
}
