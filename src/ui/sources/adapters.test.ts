import { describe, expect, it } from 'vitest';
import type { AdapterIssue, AdapterResult, CoverageEntry, IdentityItem } from '../../adapters/contract';
import type { AppInfo } from '../ports/read-model';
import { fromAdapterResult, type AdapterFacts, type AdapterTranslationOptions } from './adapters';

// ---------------------------------------------------------------------------
// Builders. AdapterResult values are written by hand in the shape the real adapters produce
// (checked against collect() with the fixture pipeline); tests may not call adapters at runtime.
// ---------------------------------------------------------------------------

const DID = 'did:plc:fixturetranslator0000001';
const AT = '2026-11-10T20:30:00.000Z';
const ENDPOINTS = { plcDirectory: 'https://plc.fixture.test', appView: 'https://appview.fixture.test' };

function identity(over: Partial<IdentityItem> = {}): IdentityItem {
  return {
    kind: 'identity',
    source: 'atproto',
    fetchedAt: AT,
    did: DID,
    didMethod: 'plc',
    handle: 'alice.fixture.test',
    handleVerified: true,
    pdsUrl: 'https://pds.fixture.test/',
    createdAt: '2025-03-01T12:00:00.000Z',
    handleHistory: [
      { handle: 'alice-old.fixture.test', firstSeenAt: '2025-03-01T12:00:00.000Z' },
      { handle: 'alice.fixture.test', firstSeenAt: '2025-09-15T08:30:00.000Z' },
    ],
    ...over,
  };
}

function cov(collection: string, fetched: number, complete = true, reason?: CoverageEntry['reason'], source: CoverageEntry['source'] = 'atproto'): CoverageEntry {
  return reason ? { source, collection, fetched, complete, reason } : { source, collection, fetched, complete };
}

function issue(over: Partial<AdapterIssue> = {}): AdapterIssue {
  return { source: 'atproto', code: 'http-error', severity: 'error', message: 'Reading failed.', retryable: true, ...over };
}

function result(over: Partial<AdapterResult> = {}): AdapterResult {
  return {
    schemaVersion: 1,
    subject: { did: DID, handle: 'alice.fixture.test', pdsUrl: 'https://pds.fixture.test' },
    fetchedAt: AT,
    items: [identity()],
    issues: [],
    coverage: [cov('app.bsky.feed.post', 60), cov('app.bsky.feed.like', 40), cov('engagement', 60, true, undefined, 'bluesky')],
    adapters: ['atproto', 'bluesky'],
    complete: true,
    ...over,
  };
}

function options(over: Partial<AdapterTranslationOptions> = {}): AdapterTranslationOptions {
  return { expectedDid: DID, apps: null, endpoints: ENDPOINTS, ...over };
}

function facts(r: AdapterResult, o: AdapterTranslationOptions = options()): AdapterFacts {
  const t = fromAdapterResult(r, o);
  if (t.kind !== 'facts') throw new Error(`expected facts, got ${t.kind}: ${t.problem.code}`);
  return t.facts;
}

const countOf = (f: AdapterFacts, nsid: string) => f.collections.find((c) => c.nsid === nsid)?.count;

// ---------------------------------------------------------------------------

describe('fromAdapterResult: subject (US-6.1)', () => {
  it('US-6.1 maps the identity card: handle, confirmed check, PDS origin, creation date, past handles', () => {
    expect(facts(result()).subject).toEqual({
      handle: 'alice.fixture.test',
      handleCheck: 'confirmed',
      pdsOrigin: 'https://pds.fixture.test',
      createdAt: '2025-03-01T12:00:00.000Z',
      pastHandles: [
        { handle: 'alice-old.fixture.test', firstSeenAt: '2025-03-01T12:00:00.000Z' },
        { handle: 'alice.fixture.test', firstSeenAt: '2025-09-15T08:30:00.000Z' },
      ],
    });
  });

  it('US-6.1 a handle that does not resolve back is not-confirmed; one that was not checked is not-checked', () => {
    expect(facts(result({ items: [identity({ handleVerified: false })] })).subject.handleCheck).toBe('not-confirmed');
    expect(facts(result({ items: [identity({ handleVerified: null })] })).subject.handleCheck).toBe('not-checked');
  });

  it('US-6.1 without an identity card, unknown pieces are null (never invented) and the handle comes from the subject', () => {
    expect(facts(result({ items: [] })).subject).toEqual({
      handle: 'alice.fixture.test',
      handleCheck: 'not-checked',
      pdsOrigin: 'https://pds.fixture.test',
      createdAt: null,
      pastHandles: null,
    });
  });

  it('US-6.1 an unavailable PLC log leaves creation date and past handles unknown', () => {
    const s = facts(result({ items: [identity({ createdAt: null, handleHistory: null })] })).subject;
    expect([s.createdAt, s.pastHandles]).toEqual([null, null]);
  });

  it('US-11.2 a non-https PDS address is passed on as given text, never turned into an origin', () => {
    expect(facts(result({ items: [identity({ pdsUrl: 'javascript:alert(1)' })] })).subject.pdsOrigin).toBe('javascript:alert(1)');
  });
});

describe('fromAdapterResult: collections (US-6.2, US-6.4, US-4.4)', () => {
  it('US-6.2 a read that hit its record limit is partial with reason record-cap, and the value is the limit', () => {
    const f = facts(result({ coverage: [cov('app.bsky.feed.like', 1000, false, 'record-cap')] }));
    expect(countOf(f, 'app.bsky.feed.like')).toEqual({ value: 1000, status: 'partial', reason: 'record-cap' });
  });

  it('US-11.1 a complete read of zero records is a confirmed zero, not unknown', () => {
    expect(countOf(facts(result({ coverage: [cov('app.bsky.graph.block', 0)] })), 'app.bsky.graph.block')).toEqual({
      value: 0,
      status: 'complete',
      reason: null,
    });
  });

  it('US-4.4 a failed collection is unknown with read-error, and the other collections are kept', () => {
    const f = facts(result({ coverage: [cov('app.bsky.feed.post', 60), cov('app.bsky.feed.repost', 0, false, 'error')] }));
    expect(countOf(f, 'app.bsky.feed.repost')).toEqual({ value: null, status: 'unknown', reason: 'read-error' });
    expect(countOf(f, 'app.bsky.feed.post')).toEqual({ value: 60, status: 'complete', reason: null });
  });

  it('US-4.4 a read that failed after some records is partial (at least what was read)', () => {
    const f = facts(result({ coverage: [cov('app.bsky.feed.like', 120, false, 'error')] }));
    expect(countOf(f, 'app.bsky.feed.like')).toEqual({ value: 120, status: 'partial', reason: 'read-error' });
  });

  it('US-4.2 a cancelled read maps to reason cancelled; an incomplete entry with no reason is a read error', () => {
    const f = facts(result({ coverage: [cov('app.bsky.feed.post', 0, false, 'aborted'), cov('app.bsky.feed.like', 0, false)] }));
    expect(countOf(f, 'app.bsky.feed.post')).toEqual({ value: null, status: 'unknown', reason: 'cancelled' });
    expect(countOf(f, 'app.bsky.feed.like')).toEqual({ value: null, status: 'unknown', reason: 'read-error' });
  });

  it('coverage labels that are not collections (engagement, (all)) never appear as collections', () => {
    const f = facts(result({ coverage: [cov('app.bsky.feed.post', 60), cov('engagement', 60, true, undefined, 'bluesky'), cov('(all)', 1)] }));
    expect(f.collections.map((c) => c.nsid)).toEqual(['app.bsky.feed.post']);
  });

  it('when the same collection is reported twice, the less complete report wins', () => {
    const f = facts(result({ coverage: [cov('app.bsky.feed.post', 60), cov('app.bsky.feed.post', 40, false, 'error', 'fixtures')] }));
    expect(f.collections).toHaveLength(1);
    expect(countOf(f, 'app.bsky.feed.post')).toEqual({ value: 40, status: 'partial', reason: 'read-error' });
  });

  it('collections are listed in a stable order (by NSID)', () => {
    const f = facts(result({ coverage: [cov('app.bsky.graph.follow', 1), cov('app.bsky.feed.post', 1), cov('app.bsky.feed.like', 1)] }));
    expect(f.collections.map((c) => c.nsid)).toEqual(['app.bsky.feed.like', 'app.bsky.feed.post', 'app.bsky.graph.follow']);
  });

  it('US-6.4 with registry info, each collection carries its app name and whether it is analysed', () => {
    const apps: AppInfo[] = [
      { appId: 'app.bsky', appName: 'Bluesky', analysed: true, collections: ['app.bsky.feed.post'] },
      { appId: 'com.whtwnd', appName: 'WhiteWind', analysed: false, collections: ['com.whtwnd.blog.entry'] },
    ];
    const f = facts(result({ coverage: [cov('app.bsky.feed.post', 60)] }), options({ apps }));
    expect(f.collections).toEqual([
      { nsid: 'app.bsky.feed.post', appId: 'app.bsky', appName: 'Bluesky', analysed: true, count: { value: 60, status: 'complete', reason: null } },
      {
        nsid: 'com.whtwnd.blog.entry',
        appId: 'com.whtwnd',
        appName: 'WhiteWind',
        analysed: false,
        count: { value: null, status: 'not-available', reason: 'not-read' },
      },
    ]);
  });

  it('US-4.4 a collection of an analysed app with no read report is unknown (read-error), not "not read"', () => {
    const apps: AppInfo[] = [{ appId: 'app.bsky', appName: 'Bluesky', analysed: true, collections: ['app.bsky.feed.post', 'app.bsky.feed.like'] }];
    const f = facts(result({ coverage: [cov('app.bsky.feed.post', 60)] }), options({ apps }));
    expect(countOf(f, 'app.bsky.feed.like')).toEqual({ value: null, status: 'unknown', reason: 'read-error' });
  });

  it('US-6.4 without registry info, app name and analysed are unknown (null) and the app id comes from the NSID', () => {
    expect(facts(result({ coverage: [cov('site.standard.document', 1)] })).collections[0]).toEqual({
      nsid: 'site.standard.document',
      appId: 'site.standard',
      appName: null,
      analysed: null,
      count: { value: 1, status: 'complete', reason: null },
    });
  });
});

describe('fromAdapterResult: collection total', () => {
  it('is the number of known collections when the repository was listed', () => {
    expect(facts(result()).collectionTotal).toEqual({ value: 2, status: 'complete', reason: null });
  });

  it('is unknown when the repository could not be listed, so zero collections never reads as an empty repository', () => {
    const f = facts(result({ coverage: [cov('(all)', 0, false, 'error')], issues: [issue({ message: 'Could not list your collections.' })] }));
    expect(f.collections).toEqual([]);
    expect(f.collectionTotal).toEqual({ value: null, status: 'unknown', reason: 'read-error' });
  });
});

describe('fromAdapterResult: problems, origin and servers contacted (US-9.1)', () => {
  it('US-9.1 passes issues on as problems, in the order given, with the supplier message as detail', () => {
    const f = facts(
      result({
        issues: [
          issue({ source: 'bluesky', code: 'not-indexed', severity: 'info', message: '3 post(s) have no public counts.', retryable: false, collection: 'app.bsky.feed.post' }),
          issue({ code: 'rate-limited', severity: 'warning', message: 'Slowed down by the server.', retryable: true }),
        ],
      }),
    );
    expect(f.problems).toEqual([
      { severity: 'info', code: 'not-indexed', where: 'app.bsky.feed.post', detail: '3 post(s) have no public counts.', retryable: false },
      { severity: 'warning', code: 'rate-limited', where: null, detail: 'Slowed down by the server.', retryable: true },
    ]);
  });

  it('US-9.1 lists the servers a live read contacted: the PDS, the PLC directory (did:plc) and the public index', () => {
    expect(facts(result()).contacted).toEqual([
      { role: 'hosting-server', origin: 'https://pds.fixture.test' },
      { role: 'account-directory', origin: 'https://plc.fixture.test' },
      { role: 'public-index', origin: 'https://appview.fixture.test' },
    ]);
  });

  it('US-9.1 a did:web account contacts no PLC directory; no public index without the bluesky adapter', () => {
    const r = result({ items: [identity({ didMethod: 'web' })], adapters: ['atproto'] });
    expect(facts(r).contacted).toEqual([{ role: 'hosting-server', origin: 'https://pds.fixture.test' }]);
  });

  it('US-10.2 a fixtures read is demo data and contacted no server', () => {
    const r = result({ adapters: ['fixtures'], items: [identity({ source: 'fixtures' })], coverage: [cov('app.bsky.feed.post', 60, true, undefined, 'fixtures')] });
    const f = facts(r);
    expect([f.origin, f.contacted]).toEqual(['demo', []]);
  });

  it('US-10.1 a single fixtures source anywhere makes the read demo, so synthetic data is never shown as real', () => {
    // Ported from the retired dashboardMode test (T16).
    expect(facts(result({ coverage: [cov('app.bsky.feed.post', 60), cov('app.bsky.feed.like', 1, true, undefined, 'fixtures')] })).origin).toBe('demo');
    expect(facts(result({ items: [identity({ source: 'fixtures' })] })).origin).toBe('demo');
    expect(facts(result()).origin).toBe('live');
  });

  it('a live read is origin live, with readAt taken from the read time', () => {
    const f = facts(result());
    expect([f.origin, f.readAt, f.did]).toEqual(['live', AT, DID]);
  });
});

describe('fromAdapterResult: unusable results (self-only)', () => {
  it('refuses a result about a different account than the one requested', () => {
    const t = fromAdapterResult(result({ subject: { did: 'did:plc:fixturesomeoneelse0000001', handle: null, pdsUrl: null } }), options());
    expect(t).toEqual({
      kind: 'unusable',
      // Raised by the translator itself, so no supplier message: presenters word it from the code.
      problem: { severity: 'error', code: 'session-mismatch', where: null, detail: '', retryable: false },
    });
  });

  it('with no identity and no error issue, reports not-found with no supplier message', () => {
    const t = fromAdapterResult(result({ subject: { did: null, handle: null, pdsUrl: null }, items: [], coverage: [], issues: [] }), options());
    expect(t).toEqual({ kind: 'unusable', problem: { severity: 'error', code: 'not-found', where: null, detail: '', retryable: true } });
  });

  it('reports the first error issue when no account could be identified', () => {
    const t = fromAdapterResult(
      result({ subject: { did: null, handle: null, pdsUrl: null }, items: [], coverage: [], issues: [issue({ code: 'not-found', message: 'Account not found.', retryable: false })] }),
      options(),
    );
    expect(t).toEqual({
      kind: 'unusable',
      problem: { severity: 'error', code: 'not-found', where: null, detail: 'Account not found.', retryable: false },
    });
  });

  it('the facts are plain JSON', () => {
    const f = facts(result());
    expect(JSON.parse(JSON.stringify(f))).toEqual(f);
  });
});
