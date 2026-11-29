import { describe, expect, it } from 'vitest';
import type { ReadModel } from '../ports/read-model';
import { SAMPLE_READS } from '../samples/read-models';
import { findJargon, plainTexts } from './jargon';
import { presentPrivacy, type PrivacyAccountView } from './privacy';

const sample = (id: string) => SAMPLE_READS.find((s) => s.id === id)!.reads;
const one = (id: string): PrivacyAccountView => presentPrivacy(sample(id)).accounts[0]!;
const fact = (v: PrivacyAccountView, label: string) => v.identity.facts.find((f) => f.label === label)!;
const row = (v: PrivacyAccountView, nsid: string) => v.records.groups.flatMap((g) => g.rows).find((r) => r.id === nsid)!;
const allViews = () => SAMPLE_READS.map((s) => presentPrivacy(s.reads));

describe("What's public: identity card (US-6.1)", () => {
  it('US-6.1 shows handle, permanent account ID, hosting server, creation date and past handles', () => {
    const v = one('complete');
    expect(v.identity.facts.map((f) => f.label)).toEqual(['Handle', 'Account ID', 'Hosting server', 'Account created', 'Past handles']);
    expect(fact(v, 'Handle')).toMatchObject({ value: 'complete.fixture.test', note: null });
    expect(fact(v, 'Account ID')).toMatchObject({ code: 'did:plc:fixturecomplete00000000001' });
    expect(fact(v, 'Hosting server')).toMatchObject({ value: 'pds.fixture.test', href: 'https://pds.fixture.test' });
    expect(fact(v, 'Account created').value).toBe('2024-02-01 09:00 UTC');
    // Past handles exclude the current one (rule ported from the retired identity card, T16).
    expect(fact(v, 'Past handles').value).toBe('old-complete.fixture.test (from 2024-02-01 09:00 UTC)');
  });

  it('US-6.1 a history with only the current handle shows "None" past handles', () => {
    const [read] = sample('empty'); // its only history entry is the current handle
    expect(fact(presentPrivacy([read!]).accounts[0]!, 'Past handles').value).toBe('None');
  });

  it('US-6.1 no handle found: says so instead of a blank, with no handle note', () => {
    const read: ReadModel = { ...sample('complete')[0]!, subject: { ...sample('complete')[0]!.subject, handle: null, handleCheck: 'not-checked' } };
    const v = presentPrivacy([read]).accounts[0]!;
    expect(fact(v, 'Handle')).toMatchObject({ value: 'No handle found', note: null });
    expect(v.heading).toBe('Account without a handle');
  });

  it('US-11.2 a hostile handle is plain text and never a link', () => {
    const hostile = '<img src=x onerror=alert(1)>';
    const read: ReadModel = { ...sample('complete')[0]!, subject: { ...sample('complete')[0]!.subject, handle: hostile } };
    const v = presentPrivacy([read]).accounts[0]!;
    expect(fact(v, 'Handle')).toMatchObject({ value: hostile, href: null });
    expect(v.heading).toBe(hostile);
  });

  it('US-6.1 a missing piece reads "Unknown", never blank, and an unchecked handle says so', () => {
    const v = one('partial');
    expect(fact(v, 'Handle').note).toBe('Not checked: SocialLens could not confirm this handle points to this account.');
    expect(fact(v, 'Account created').value).toBe('Unknown');
    expect(fact(v, 'Past handles').value).toBe('Unknown');
    for (const f of v.identity.facts) expect(f.value.trim(), f.label).not.toBe('');
  });

  it('US-6.1 a handle that does not point back is flagged as not confirmed', () => {
    const [, work] = presentPrivacy(sample('two-accounts')).accounts;
    expect(fact(work!, 'Handle').note).toBe('Not confirmed: this handle does not point back to this account.');
  });

  it('US-11.2 a non-https hosting address is shown as text and never becomes a link', () => {
    expect(fact(one('partial'), 'Hosting server')).toMatchObject({ value: 'javascript:alert(1)', href: null });
  });
});

describe("What's public: records anyone can list (US-6.2, US-6.4)", () => {
  it('US-6.2 each row shows a friendly name first, the technical id second, and what anyone can see', () => {
    const r = row(one('complete'), 'app.bsky.feed.like');
    expect(r).toMatchObject({ name: 'Likes', code: 'app.bsky.feed.like', valueText: '840', statusText: '' });
    expect(r.meaning).toBe('Anyone can list every post you liked.');
  });

  it('US-6.2 a capped count reads "At least 1,000", labelled partial, with the limit explained', () => {
    expect(row(one('partial'), 'app.bsky.feed.like')).toMatchObject({
      valueText: 'At least 1,000',
      statusText: 'Partial',
      reasonText: 'SocialLens stopped at its 1,000-record limit, so there may be more.',
    });
  });

  it('US-11.1 a confirmed zero reads "None"; an unknown count reads "Unknown", never 0', () => {
    expect(row(one('complete'), 'app.bsky.graph.block')).toMatchObject({ valueText: 'None', statusText: '', reasonText: null });
    const unknown = row(one('partial'), 'app.bsky.feed.repost');
    expect(unknown).toMatchObject({ valueText: 'Unknown', statusText: 'Unknown' });
    expect(unknown.valueText).not.toMatch(/\d/);
  });

  it('US-4.4 US-14.4 a collection that failed is labelled unknown with what to do next, and the rest still show', () => {
    const v = one('partial');
    expect(row(v, 'app.bsky.feed.repost')).toMatchObject({
      valueText: 'Unknown',
      reasonText: 'This could not be read. Try "Read again" on the Accounts page.',
    });
    expect(row(v, 'app.bsky.graph.follow')).toMatchObject({ valueText: '431', statusText: '' });
  });

  it('groups rows by app, Bluesky first, in a stable order', () => {
    const v = one('complete');
    expect(v.records.groups.map((g) => g.name)).toEqual(['Bluesky', 'WhiteWind']);
    expect(v.records.groups[0]!.rows.map((r) => r.name)).toEqual(['Profile', 'Posts', 'Likes', 'Reposts', 'Blocks', 'Follows', 'Lists']);
  });

  it('US-6.4 an app SocialLens does not analyse is listed by name and marked "not analysed"', () => {
    const ww = one('complete').records.groups.find((g) => g.name === 'WhiteWind')!;
    expect(ww).toMatchObject({ code: 'com.whtwnd', note: 'Present in your repository. SocialLens does not analyse this app.' });
    expect(ww.rows[0]).toMatchObject({ name: 'Entry records', code: 'com.whtwnd.blog.entry', valueText: '3' });
  });

  it('US-6.4 an app without a known name is shown by its id as technical detail, never as the heading', () => {
    const g = one('partial').records.groups.find((x) => x.code === 'fyi.unravel')!;
    expect(g.name).toBe('An app SocialLens does not recognise');
    expect(g.note).toBe('Present in your repository. SocialLens cannot tell whether it analyses this app.');
  });

  it('US-6.4 a collection that was not read says so instead of showing a number', () => {
    const read: ReadModel = {
      ...sample('complete')[0]!,
      collections: [{ nsid: 'com.whtwnd.blog.entry', appId: 'com.whtwnd', appName: 'WhiteWind', analysed: false, count: { value: null, status: 'not-available', reason: 'not-read' } }],
      collectionTotal: { value: 1, status: 'complete', reason: null },
    };
    expect(presentPrivacy([read]).accounts[0]!.records.groups[0]!.rows[0]).toMatchObject({
      valueText: 'Not read',
      statusText: 'Not read',
      reasonText: 'SocialLens does not read records from this app.',
    });
  });

  it('summarises how many kinds of records exist, or says the list could not be read', () => {
    expect(one('complete').records.summary).toBe('Your repository has public records of 8 kinds.');
    const unlisted: ReadModel = { ...sample('complete')[0]!, collections: [], collectionTotal: { value: null, status: 'unknown', reason: 'read-error' } };
    expect(presentPrivacy([unlisted]).accounts[0]!.records.summary).toBe(
      'The list of your records could not be read, so this page cannot say what is public. Try "Read again" on the Accounts page.',
    );
  });
});

describe("What's public: blocks warning (US-6.3)", () => {
  it('US-6.3 when block records exist, a card says blocks are public, how many, and what you can do', () => {
    expect(one('partial').blocks).toEqual({
      heading: 'Your blocks are public',
      countText: '7 blocks',
      body: 'Anyone can list the accounts you have blocked. The Bluesky app does not show this list, but the records are public.',
      action: 'If you would rather keep this private, muting is an alternative: mutes are not stored in your public records.',
    });
  });

  it('US-6.3 no card when there are no blocks (confirmed zero), and none for the empty account', () => {
    expect(one('complete').blocks).toBeNull();
    expect(one('empty').blocks).toBeNull();
  });
});

describe("What's public: page-wide rules", () => {
  it('US-13.3 one section per account in scope: one account, or two', () => {
    expect(presentPrivacy(sample('complete')).accounts).toHaveLength(1);
    const two = presentPrivacy(sample('two-accounts')).accounts;
    expect(two.map((a) => a.heading)).toEqual(['alex.fixture.test', 'alex-work.fixture.test']);
    expect(two[0]!.blocks?.countText).toBe('3 blocks');
    expect(two[1]!.blocks).toBeNull();
  });

  it('US-11.3 every time shown says UTC', () => {
    for (const vm of allViews()) {
      for (const a of vm.accounts) {
        expect(a.readAtText).toMatch(/ UTC$/);
        expect(fact(a, 'Account created').value).toMatch(/ UTC$|^Unknown$/);
      }
    }
  });

  it('US-6.6 no score, grade, rating or risk level appears anywhere', () => {
    for (const vm of allViews()) expect(JSON.stringify(vm)).not.toMatch(/\b(score|grade|rating|risk)/i);
  });

  it('US-14.2 the page and every section say what they show, with an info text', () => {
    for (const vm of allViews()) {
      expect(vm.intro).not.toBe('');
      for (const a of vm.accounts) {
        for (const help of [a.identity.help, a.records.help]) {
          expect(help.whatThisShows).not.toBe('');
          expect(help.info).not.toBe('');
        }
      }
    }
  });

  it('US-14.3 no unexplained jargon: plain text never shows a raw NSID, DID or "PDS"', () => {
    for (const vm of allViews()) expect(findJargon(plainTexts(vm))).toEqual([]);
  });

  it('US-14.4 every count that is not complete explains itself', () => {
    for (const vm of allViews()) {
      for (const r of vm.accounts.flatMap((a) => a.records.groups.flatMap((g) => g.rows))) {
        if (r.statusText !== '') expect(r.reasonText, r.id).not.toBeNull();
      }
    }
  });

  it('the view model is plain JSON', () => {
    for (const vm of allViews()) expect(JSON.parse(JSON.stringify(vm))).toEqual(vm);
  });
});

describe('jargon scan (shared by every page)', () => {
  it('flags raw NSIDs, DIDs and "PDS", and ignores technical fields', () => {
    expect(findJargon(['Likes', 'app.bsky.feed.like', 'did:plc:abc', 'Your PDS', 'pds.fixture.test'])).toEqual([
      'app.bsky.feed.like',
      'did:plc:abc',
      'Your PDS',
    ]);
    expect(plainTexts({ name: 'Likes', code: 'app.bsky.feed.like', href: 'https://x.test', id: 'app.bsky.feed.like', nested: [{ label: 'A' }] })).toEqual([
      'Likes',
      'A',
    ]);
  });
});
