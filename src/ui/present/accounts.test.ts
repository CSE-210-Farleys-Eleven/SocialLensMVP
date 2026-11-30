/**
 * Accounts presenter (spec US-9, US-3.1; task T16). Ports the old coverageSection assertions (7, from
 * the retired present/identity.test.ts). Deliberate changes are marked "REPLACED":
 *   - a complete empty collection reads "None" (US-11.1), not "0" + "Observed zero";
 *   - an unknown collection shows a friendly name with its id as code (US-14.3), not the raw id.
 */
import { describe, expect, it } from 'vitest';
import type { Problem, ReadModel } from '../ports/read-model';
import { SAMPLE_READS } from '../samples/read-models';
import { presentAccounts, type AccountsAccountView } from './accounts';
import { findJargon, plainTexts } from './jargon';
import { presentOverview } from './overview';

const sample = (id: string) => SAMPLE_READS.find((s) => s.id === id)!.reads;
const one = (id: string): AccountsAccountView => presentAccounts(sample(id)).accounts[0]!;
const row = (v: AccountsAccountView, nsid: string) => v.collections.rows.find((r) => r.code === nsid)!;
const base = sample('complete')[0]!;

describe('Accounts: what was read (US-9.1)', () => {
  it('US-9.1 one row per collection: friendly name, technical id, status, records', () => {
    expect(row(one('complete'), 'app.bsky.feed.like')).toEqual({
      name: 'Likes',
      code: 'app.bsky.feed.like',
      statusText: 'Complete',
      valueText: '840',
      reasonText: null,
    });
  });

  it('US-9.1 complete -> count; capped -> "At least N" with the limit; failed with nothing read -> Unknown with what to do', () => {
    const v = one('partial');
    expect(row(v, 'app.bsky.graph.follow')).toMatchObject({ statusText: 'Complete', valueText: '431' });
    expect(row(v, 'app.bsky.feed.like')).toMatchObject({
      statusText: 'Partial',
      valueText: 'At least 1,000',
      reasonText: 'SocialLens stopped at its 1,000-record limit, so there may be more.',
    });
    expect(row(v, 'app.bsky.feed.repost')).toMatchObject({
      statusText: 'Unknown',
      valueText: 'Unknown',
      reasonText: 'This could not be read. Try "Read again" on the Accounts page.',
    });
  });

  it('REPLACED (US-11.1): a complete empty collection reads "None"', () => {
    expect(row(one('empty'), 'app.bsky.feed.post')).toMatchObject({ statusText: 'Complete', valueText: 'None' });
  });

  it('REPLACED (US-14.3): an unknown collection gets a friendly name, with its id as technical detail', () => {
    expect(row(one('partial'), 'fyi.unravel.frontpage.post')).toMatchObject({ name: 'Post records', code: 'fyi.unravel.frontpage.post' });
  });

  it('US-11.2 technical ids are code and nothing on the page is a link', () => {
    const vm = presentAccounts(sample('partial'));
    expect(JSON.stringify(vm)).not.toMatch(/"href"/);
    expect(findJargon(plainTexts(vm))).toEqual([]);
  });

  it('US-9.1 says how many kinds were read completely, in the same words as the Overview', () => {
    for (const id of ['complete', 'partial', 'empty']) {
      expect(one(id).summaryText).toBe(presentOverview(sample(id)).accounts[0]!.coverage.text);
    }
  });

  it('when the record list could not be read, the page says so instead of an empty table', () => {
    const read: ReadModel = { ...base, collections: [], collectionTotal: { value: null, status: 'unknown', reason: 'read-error' } };
    const v = presentAccounts([read]).accounts[0]!;
    expect(v.collections.rows).toEqual([]);
    expect(v.collections.emptyText).toBe('The list of your records could not be read. Try "Read again" on the Accounts page.');
  });
});

describe('Accounts: problems and servers (US-9.1)', () => {
  it('US-9.1 lists problems errors first, with the supplier message as given (hostile text stays text)', () => {
    const p = one('partial').problems;
    expect(p.rows.map((r) => r.severityText)).toEqual(['Error', 'Warning']);
    expect(p.rows[0]).toEqual({
      severityText: 'Error',
      text: 'Reading reposts failed (HTTP 502). <img src=x onerror=alert(1)> Try again later.',
      where: 'Reposts',
      code: 'app.bsky.feed.repost',
    });
    expect(p.rows[1]).toMatchObject({ where: 'Interaction counts', code: 'engagement' });
  });

  it('errors come first even when a warning was reported earlier', () => {
    const problems: Problem[] = [
      { severity: 'info', code: 'not-indexed', where: null, detail: 'FYI.', retryable: false },
      { severity: 'warning', code: 'rate-limited', where: null, detail: 'Slowed.', retryable: true },
      { severity: 'error', code: 'http-error', where: null, detail: 'Failed.', retryable: true },
    ];
    expect(presentAccounts([{ ...base, problems }]).accounts[0]!.problems.rows.map((r) => r.severityText)).toEqual(['Error', 'Warning', 'Note']);
  });

  it('a problem SocialLens raised itself is worded from its code', () => {
    const problems: Problem[] = [{ severity: 'error', code: 'session-mismatch', where: null, detail: '', retryable: false }];
    expect(presentAccounts([{ ...base, problems }]).accounts[0]!.problems.rows[0]!.text).toBe(
      'The data read belongs to a different account, so it was not shown.',
    );
  });

  it('no problems -> a plain empty text', () => {
    expect(one('complete').problems).toMatchObject({ rows: [], emptyText: 'No problems were reported.' });
  });

  it('US-9.1 lists the servers this read contacted, by what they are, as text', () => {
    const live: ReadModel = {
      ...base,
      origin: 'live',
      contacted: [
        { role: 'hosting-server', origin: 'https://pds.fixture.test' },
        { role: 'account-directory', origin: 'https://plc.fixture.test' },
        { role: 'public-index', origin: 'https://appview.fixture.test' },
      ],
    };
    // US-14.3: each server by what it is; the address is technical detail.
    expect(presentAccounts([live]).accounts[0]!.servers.rows).toEqual([
      { name: 'Your hosting server', code: 'https://pds.fixture.test' },
      { name: 'Public account directory', code: 'https://plc.fixture.test' },
      { name: 'Public Bluesky index', code: 'https://appview.fixture.test' },
    ]);
  });

  it('US-10.1 a demo read contacted no server, and says why', () => {
    const demo: ReadModel = { ...base, contacted: [] };
    expect(presentAccounts([demo]).accounts[0]!.servers).toMatchObject({
      rows: [],
      emptyText: 'No servers were contacted: this is synthetic demo data.',
    });
  });

  it('US-11.3 says when it was read, in UTC', () => {
    expect(one('complete').readAtText).toBe('Read 2026-11-10 20:30 UTC');
  });
});

describe('Accounts: actions (US-9.2, US-3.1)', () => {
  it('US-9.2 US-3.1 a live account offers Read again and Sign out, and says nothing is deleted', () => {
    const live: ReadModel = { ...base, origin: 'live' };
    expect(presentAccounts([live]).accounts[0]!.actions).toEqual({
      readAgain: 'Read again',
      leave: 'Sign out',
      leaveNote: 'Signing out removes this account’s data from this page. Nothing is deleted from your account.',
    });
  });

  it('US-10.1 a demo account offers Leave demo instead of Sign out', () => {
    expect(one('complete').actions).toEqual({
      readAgain: 'Read again',
      leave: 'Leave demo',
      leaveNote: 'The demo data is synthetic. Leaving clears it and returns to the start.',
    });
  });
});

describe('Accounts: page-wide rules', () => {
  const all = () => SAMPLE_READS.map((s) => presentAccounts(s.reads));

  it('US-13.3 one section per account in scope, never combined', () => {
    expect(presentAccounts(sample('two-accounts')).accounts.map((a) => a.heading)).toEqual(['alex.fixture.test', 'alex-work.fixture.test']);
  });

  it('US-14.2 every section says what it shows; US-6.6 no score words', () => {
    for (const vm of all()) {
      for (const a of vm.accounts) for (const h of [a.collections.help, a.problems.help, a.servers.help]) expect(h.whatThisShows && h.info).toBeTruthy();
      expect(JSON.stringify(vm)).not.toMatch(/\b(score|grade|rating|risk)/i);
    }
  });

  it('the view model is plain JSON', () => {
    for (const vm of all()) expect(JSON.parse(JSON.stringify(vm))).toEqual(vm);
  });
});
