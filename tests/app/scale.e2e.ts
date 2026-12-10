// Does the display hold when an account is extreme? For each extreme fake account, every page is
// checked at a desktop and a phone width: nothing spills sideways, no text is cut off, no ordinary
// word is split by a too-narrow column, and charts draw.
// A full-page screenshot of every combination is kept under test-results/scale-screenshots/.
import { expect, test } from '@playwright/test';
import { inspectLayout } from '../support/layout';
import { PAGES, goTo, open, readFinished, report, signIn } from './helpers';

const ACCOUNTS: { name: string; what: string; expect: Record<string, string> }[] = [
  { name: 'large', what: '1,200 posts (read stops at 1,000)', expect: { Overview: 'At least 1,000 posts and replies' } },
  { name: 'hugeCounts', what: 'posts with millions of likes', expect: {} },
  { name: 'manyApps', what: '20 apps, 60 collections', expect: { 'What’s public': '60 kinds' } },
  { name: 'longHistory', what: 'posts over about ten years', expect: {} },
  { name: 'longText', what: 'a very long handle and display name', expect: {} },
];

const VIEWPORTS = [
  { label: 'desktop', width: 1280, height: 800 },
  { label: 'phone', width: 390, height: 844 },
];

for (const account of ACCOUNTS) {
  for (const viewport of VIEWPORTS) {
    test(`${account.name} (${account.what}) holds together on a ${viewport.label}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page, account.name);
      const handle = await page.evaluate(() => (window as never as { sociallensTest: { network: { spec: { accounts: { handle: string }[] } } } }).sociallensTest.network.spec.accounts[0]!.handle);
      await signIn(page, handle);
      await readFinished(page);

      const problems: string[] = [];
      for (const name of PAGES) {
        await goTo(page, name);
        if (account.expect[name]) await expect(report(page)).toContainText(account.expect[name]!);
        await page.screenshot({ path: `test-results/scale-screenshots/${account.name}-${viewport.label}-${name.replace(/[^a-z]/gi, '')}.png`, fullPage: true });

        const layout = await page.evaluate(inspectLayout, 'body');
        if (layout.pageScrollsSideways) problems.push(`${name}: the page scrolls sideways`);
        for (const el of layout.spilling) problems.push(`${name}: spills past the right edge: ${el}`);
        for (const el of layout.clipped) problems.push(`${name}: text cut off: ${el}`);
        for (const el of layout.squeezed) problems.push(`${name}: too narrow for an ordinary word: ${el}`);
        if (layout.brokenBars > 0) problems.push(`${name}: ${layout.brokenBars} of ${layout.bars} chart bars have no width or sit outside the chart`);
        if (name === 'Activity' && layout.bars === 0) problems.push('Activity: the timeline drew no bars');
      }
      expect(problems).toEqual([]);
    });
  }
}

test.describe('the layout check itself', () => {
  test('notices a spilling element, cut-off text, a sideways scroll and a broken chart bar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, 'typical');
    await signIn(page, 'alice.fixture.test');
    await readFinished(page);
    await goTo(page, 'Activity');

    const clean = await page.evaluate(inspectLayout, 'body');
    expect(clean).toMatchObject({ pageScrollsSideways: false, spilling: [], clipped: [], squeezed: [], brokenBars: 0 });
    expect(clean.bars).toBeGreaterThan(0);

    await page.evaluate(() => {
      const report = document.querySelector('#report')!;
      report.insertAdjacentHTML('beforeend', '<div class="planted-wide" style="width:900px">a block wider than the phone</div>');
      report.insertAdjacentHTML('beforeend', '<p class="planted-clip" style="width:60px;overflow:hidden;white-space:nowrap">text that cannot fit in sixty pixels</p>');
      report.insertAdjacentHTML('beforeend', '<table style="width:100%"><tr><th class="planted-squeeze" style="width:20px;max-width:20px;overflow-wrap:anywhere">Impressions</th><td>x</td></tr></table>');
      (document.querySelector('.plot .bar-slot') as HTMLElement).style.cssText += ';width:0;flex:0 0 0;min-width:0';
    });
    const broken = await page.evaluate(inspectLayout, 'body');
    expect(broken.pageScrollsSideways).toBe(true);
    expect(broken.spilling.join(' ')).toContain('planted-wide');
    expect(broken.clipped.join(' ')).toContain('planted-clip');
    expect(broken.squeezed.join(' ')).toContain('planted-squeeze');
    expect(broken.brokenBars).toBe(1);
  });
});
