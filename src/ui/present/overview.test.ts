import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ReadModel } from '../ports/read-model';
import { SAMPLE_READS } from '../samples/read-models';
import type { PageId } from '../state/workspace';
import { findJargon, plainTexts } from './jargon';
import { presentOverview, type OverviewAccountView } from './overview';
import { presentPrivacy } from './privacy';

const sample = (id: string) => SAMPLE_READS.find((s) => s.id === id)!.reads;
const one = (id: string): OverviewAccountView => presentOverview(sample(id)).accounts[0]!;
const allViews = () => SAMPLE_READS.map((s) => presentOverview(s.reads));
const knownSum = (r: ReadModel) => r.collections.reduce((n, c) => n + (c.count.value ?? 0), 0);

describe('Overview: the five parts (US-5.1)', () => {
  it('US-5.1 identity line: the handle, its check status and the permanent ID as technical detail', () => {
    expect(one('complete').identity).toEqual({ handle: 'complete.fixture.test', note: null, code: 'did:plc:fixturecomplete00000000001' });
    expect(one('partial').identity.note).toBe('Not checked: SocialLens could not confirm this handle points to this account.');
  });

  it('US-5.1 public records: the total, then the three largest kinds, linking to What’s public', () => {
    const r = one('complete').records;
    const total = knownSum(sample('complete')[0]!);
    expect(r.totalText).toBe(`${total.toLocaleString('en-US')} public records`);
    expect(r.statusText).toBe('');
    expect(r.top.map((t) => [t.name, t.valueText])).toEqual([
      ['Likes', '840'],
      ['Follows', '212'],
      ['Reposts', '64'],
    ]);
    expect(r.link).toEqual({ page: 'privacy', label: 'See what’s public' });
  });

  it('US-5.1 posting headline: posts read, originals vs replies', () => {
    expect(one('complete').posting).toMatchObject({
      available: true,
      headline: '60 posts and replies',
      statusText: '',
      breakdown: '45 original posts, 15 replies',
    });
  });

  it('US-5.1 up to three privacy highlights, linking to What’s public', () => {
    const h = one('complete').highlights;
    expect(h.items.map((i) => [i.title, i.text])).toEqual([
      ['Your likes are public', '840 likes'],
      ['Your follows are public', '212 follows'],
      ['Other apps store data in your repository', 'WhiteWind'],
    ]);
    expect(h.link).toEqual({ page: 'privacy', label: 'Review what’s public' });
  });

  it('US-5.1 coverage line, linking to Accounts', () => {
    expect(one('complete').coverage).toEqual({
      text: 'All 8 kinds of records were read completely.',
      link: { page: 'accounts', label: 'See what was read' },
    });
    expect(one('partial').coverage.text).toBe('5 of 8 kinds of records were read completely.');
  });
});

describe('Overview: honesty (US-5.2, US-5.3, US-11)', () => {
  it('US-5.1 at most three highlights, in a fixed order, even when there are more', () => {
    // partial has four candidates: blocks, likes, follows and an app SocialLens does not recognise
    expect(one('partial').highlights.items.map((i) => i.id)).toEqual(['public-blocks', 'public-likes', 'public-follows']);
  });

  it('US-5.2 the blocks highlight comes first and reads exactly like What’s public', () => {
    const overview = one('partial').highlights.items[0]!;
    const privacy = presentPrivacy(sample('partial')).accounts[0]!.blocks!;
    expect(overview).toEqual({ id: 'public-blocks', title: privacy.heading, text: privacy.countText });
  });

  it('US-5.3 when analysis failed, records still show and posting says why it is missing', () => {
    const [, work] = presentOverview(sample('two-accounts')).accounts;
    expect(work!.records.totalText).toBe('67 public records');
    expect(work!.posting).toMatchObject({
      available: false,
      headline: 'Not available',
      statusText: 'Not available',
      breakdown: null,
      reasonText: 'The calculation did not finish. Try "Read again" on the Accounts page.',
    });
  });

  it('when posting activity has no supplier yet, it says so instead of showing zero', () => {
    const read: ReadModel = { ...sample('complete')[0]!, posting: null };
    expect(presentOverview([read]).accounts[0]!.posting).toMatchObject({ available: false, reasonText: 'SocialLens cannot show this yet.' });
  });

  it('US-11.1 a partial read gives lower bounds, labelled and explained, never a bare number', () => {
    const v = one('partial');
    expect(v.records).toMatchObject({
      totalText: 'At least 2,445 public records',
      statusText: 'Partial',
      reasonText: 'Some kinds of records could not be fully read, so there may be more. See What’s public for details.',
    });
    expect(v.posting).toMatchObject({
      headline: 'At least 1,000 posts and replies',
      statusText: 'Partial',
      breakdown: '688 original posts, 300 replies, 12 not classified',
      reasonText: 'SocialLens stopped at its 1,000-record limit, so there may be more.',
    });
  });

  it('US-11.1 records that exist but were not read are never worded as none', () => {
    // An account whose only records belong to an app SocialLens does not read (found by the
    // Checkpoint 1 review with live-shaped data): the repository is not empty.
    const base = sample('empty')[0]!;
    const unreadOnly: ReadModel = {
      ...base,
      collectionTotal: { value: 1, status: 'complete', reason: null },
      collections: [{ nsid: 'pub.leaflet.document', appId: 'pub.leaflet', appName: 'Leaflet', analysed: false, count: { value: null, status: 'not-available', reason: 'not-read' } }],
    };
    const records = presentOverview([unreadOnly]).accounts[0]!.records;
    expect(records.totalText).toBe('Not counted');
    expect(records.statusText).toBe('Not read');
    expect(records.reasonText).toBe('Your repository has records from apps SocialLens does not read yet. See What’s public for details.');
    expect(records.totalText).not.toContain('No public records');
  });

  it('US-11.1 confirmed empty reads as none, not unknown', () => {
    const v = one('empty');
    expect(v.records).toMatchObject({ totalText: 'No public records yet', statusText: '', top: [] });
    expect(v.posting).toMatchObject({ headline: 'No posts yet', breakdown: null });
    expect(v.highlights).toMatchObject({ items: [], emptyText: 'No likes, follows or blocks were found in what was read.' });
    expect(v.coverage.text).toBe('All 5 kinds of records were read completely.');
  });

  it('when the record list could not be read, nothing claims to be complete', () => {
    const read: ReadModel = { ...sample('complete')[0]!, collections: [], collectionTotal: { value: null, status: 'unknown', reason: 'read-error' } };
    const v = presentOverview([read]).accounts[0]!;
    expect(v.records).toMatchObject({ totalText: 'Unknown', statusText: 'Unknown', top: [] });
    expect(v.highlights.emptyText).toBe('Highlights need the list of your records, which could not be read.');
    expect(v.coverage.text).toBe('The list of your records could not be read. Try "Read again" on the Accounts page.');
  });
});

describe('Overview: page-wide rules', () => {
  it('US-13.3 one section per account in scope', () => {
    expect(presentOverview(sample('two-accounts')).accounts.map((a) => a.heading)).toEqual(['alex.fixture.test', 'alex-work.fixture.test']);
  });

  it('page links name real pages (checked at compile time against the state PageId)', () => {
    const v = one('complete');
    const pages: PageId[] = [v.records.link.page, v.highlights.link.page, v.coverage.link.page];
    expect(pages).toEqual(['privacy', 'privacy', 'accounts']);
  });

  it('US-11.3 the read time says UTC', () => {
    for (const vm of allViews()) for (const a of vm.accounts) expect(a.readAtText).toMatch(/^Read .+ UTC$/);
  });

  it('US-14.2 every section says what it shows, with an info text', () => {
    for (const vm of allViews()) {
      expect(vm.intro).not.toBe('');
      for (const a of vm.accounts) {
        for (const help of [a.records.help, a.posting.help, a.highlights.help]) {
          expect(help.whatThisShows).not.toBe('');
          expect(help.info).not.toBe('');
        }
      }
    }
  });

  it('US-14.3 no unexplained jargon, and US-6.6 no score words', () => {
    for (const vm of allViews()) {
      expect(findJargon(plainTexts(vm))).toEqual([]);
      expect(JSON.stringify(vm)).not.toMatch(/\b(score|grade|rating|risk)/i);
    }
  });

  it('the view model is plain JSON', () => {
    for (const vm of allViews()) expect(JSON.parse(JSON.stringify(vm))).toEqual(vm);
  });

  it('spec §5.2 rule 1: the Overview imports no other page presenter', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    // Matches `… from './x'` and side-effect `import './x'`.
    const imports = [...readFileSync(join(here, 'overview.ts'), 'utf8').matchAll(/(?:from|import)\s+'([^']+)'/g)].map((m) => m[1]);
    for (const page of ['./privacy', './activity', './engagement', './accounts']) expect(imports).not.toContain(page);
  });
});
