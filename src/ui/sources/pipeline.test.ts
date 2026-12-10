import { describe, expect, it } from 'vitest';
import type { AdapterIssue, AdapterResult, CoverageEntry, IdentityItem } from '../../adapters/contract';
import type { AnalyticsResult } from '../../analytics/contract';
import type { PipelineIssue, PipelineOutcome, PipelineRead, PipelineSession, ReadOptions } from '../../pipeline/contract';
import type { LoadOutcome, LoadStep } from '../ports/commands';
import type { ReadModel } from '../ports/read-model';
import { readProblemText } from '../present/words';
import { assembleRead, createLoaderPort } from './pipeline';

// ---------------------------------------------------------------------------
// Builders. Pipeline reads are written by hand in the shape the real pipeline produces (checked
// against the real modules in tests/integration/); tests may not call other modules at runtime.
// ---------------------------------------------------------------------------

const DID = 'did:plc:fixtureloader00000000001';
const PDS = 'https://pds.fixture.test';
const AT = '2026-11-10T20:30:00.000Z';
const ENDPOINTS = { plcDirectory: 'https://plc.fixture.test', appView: 'https://appview.fixture.test' };

const identity: IdentityItem = {
  kind: 'identity',
  source: 'atproto',
  fetchedAt: AT,
  did: DID,
  didMethod: 'plc',
  handle: 'alice.fixture.test',
  handleVerified: true,
  pdsUrl: PDS,
  createdAt: '2025-03-01T12:00:00.000Z',
  handleHistory: [{ handle: 'alice.fixture.test', firstSeenAt: '2025-03-01T12:00:00.000Z' }],
};

function cov(collection: string, fetched: number, complete = true, reason?: CoverageEntry['reason'], source: CoverageEntry['source'] = 'atproto'): CoverageEntry {
  return reason ? { source, collection, fetched, complete, reason } : { source, collection, fetched, complete };
}

const readError = (over: Partial<AdapterIssue> = {}): AdapterIssue => ({
  source: 'atproto', code: 'http-error', severity: 'error', message: 'Your data server did not answer.', retryable: true, ...over,
});

function adapters(over: Partial<AdapterResult> = {}): AdapterResult {
  return {
    schemaVersion: 1,
    subject: { did: DID, handle: 'alice.fixture.test', pdsUrl: PDS },
    fetchedAt: AT,
    items: [identity],
    issues: [],
    coverage: [cov('app.bsky.feed.post', 5), cov('app.bsky.feed.like', 3), cov('engagement', 5, true, undefined, 'bluesky')],
    adapters: ['atproto', 'bluesky'],
    complete: true,
    ...over,
  };
}

function analytics(): AnalyticsResult {
  const metric = (total: number) => ({ status: 'complete' as const, total, average: total / 5, measuredPosts: 5 });
  return {
    fetchedAt: AT,
    activity: { status: 'complete', postCount: 5, originals: 4, replies: 1, unknownReplyStatus: 0, undatedPosts: 0, byUtcDay: [{ date: '2026-11-09', postCount: 5 }] },
    engagement: { likeCount: metric(12), repostCount: metric(1), replyCount: metric(0), quoteCount: metric(2) },
    coverage: { posts: [cov('app.bsky.feed.post', 5)], engagement: [cov('engagement', 5, true, undefined, 'bluesky')] },
  };
}

function registry(over: Partial<NonNullable<PipelineRead['registry']>> = {}): NonNullable<PipelineRead['registry']> {
  return {
    schemaVersion: 1,
    generatedAt: AT,
    accounts: [
      {
        did: DID,
        handle: 'alice.fixture.test',
        pdsUrl: PDS,
        verification: 'self',
        apps: [
          { id: 'app.bsky', name: 'Bluesky', supported: true, collections: ['app.bsky.feed.post', 'app.bsky.feed.like'] },
          { id: 'pub.leaflet', name: 'Leaflet', supported: false, collections: ['pub.leaflet.document'] },
        ],
      },
    ],
    issues: [],
    complete: true,
    timingsMs: { total: 1 },
    ...over,
  };
}

function read(over: Partial<PipelineRead> = {}): PipelineRead {
  return {
    schemaVersion: 1,
    did: DID,
    startedAt: AT,
    finishedAt: AT,
    registry: registry(),
    adapters: adapters(),
    analytics: analytics(),
    endpoints: ENDPOINTS,
    issues: [],
    ...over,
  };
}

const pipelineIssue = (over: Partial<PipelineIssue>): PipelineIssue => ({
  source: 'pipeline', code: 'stage-crashed', stage: 'reading', severity: 'error', message: 'Reading your public data stopped unexpectedly.', retryable: true, ...over,
});

function model(outcome: LoadOutcome): ReadModel {
  if (outcome.kind !== 'done') throw new Error(`expected done, got ${outcome.kind}`);
  return outcome.model;
}

// ---------------------------------------------------------------------------

describe('assembleRead: a complete read', () => {
  it('merges the three suppliers into one live read model', () => {
    const m = model(assembleRead(read()));

    expect(m.did).toBe(DID);
    expect(m.origin).toBe('live');
    expect(m.readAt).toBe(AT);
    expect(m.subject.handle).toBe('alice.fixture.test');
    // adapters: what was read. registry: app names, and the app that was not read.
    expect(m.collections.map((c) => [c.nsid, c.appName, c.count.value, c.count.reason])).toEqual([
      ['app.bsky.feed.like', 'Bluesky', 3, null],
      ['app.bsky.feed.post', 'Bluesky', 5, null],
      ['pub.leaflet.document', 'Leaflet', null, 'not-read'],
    ]);
    // analytics
    expect(m.posting?.posts).toEqual({ value: 5, status: 'complete', reason: null });
    expect(m.engagement?.metrics.likes).toEqual({ total: { value: 12, status: 'complete', reason: null }, measuredPosts: 5 });
    // no supplier for observations (gap G-4): null, never an empty list
    expect(m.observations).toBeNull();
    expect(m.problems).toEqual([]);
    expect(m.contacted.map((s) => s.origin)).toEqual([PDS, ENDPOINTS.plcDirectory, ENDPOINTS.appView]);
  });

  it('is plain JSON', () => {
    const outcome = assembleRead(read());
    expect(JSON.parse(JSON.stringify(outcome))).toEqual(outcome);
  });
});

describe('assembleRead: partial reads stay on the dashboard (US-4.4)', () => {
  it('keeps what was read when one source failed, and carries every supplier problem', () => {
    const m = model(
      assembleRead(
        read({
          registry: registry({ issues: [{ source: 'registry', code: 'rate-limited', severity: 'warning', message: "Couldn't list your apps", retryable: true }] }),
          adapters: adapters({
            issues: [readError({ source: 'bluesky', code: 'rate-limited', message: 'The public index is busy.' })],
            coverage: [cov('app.bsky.feed.post', 5), cov('engagement', 0, false, 'error', 'bluesky')],
            complete: false,
          }),
        }),
      ),
    );
    expect(m.posting?.posts.value).toBe(5);
    // registry problems first, then the adapters'
    expect(m.problems.map((p) => [p.code, p.severity])).toEqual([['rate-limited', 'warning'], ['rate-limited', 'error']]);
  });

  it('a registry that did not run still gives a read, with app names unknown', () => {
    const m = model(assembleRead(read({ registry: null })));
    expect(m.collections.map((c) => [c.nsid, c.appName, c.analysed])).toEqual([
      ['app.bsky.feed.like', null, null],
      ['app.bsky.feed.post', null, null],
    ]);
  });

  it('an empty account with no errors is a read, not a failure', () => {
    const m = model(
      assembleRead(read({ registry: registry({ accounts: [{ ...registry().accounts[0]!, apps: [] }] }), adapters: adapters({ coverage: [] }) })),
    );
    expect(m.collections).toEqual([]);
    expect(m.collectionTotal).toEqual({ value: 0, status: 'complete', reason: null });
  });
});

describe('assembleRead: analytics missing is never shown as zero', () => {
  it('null analytics gives null posting and engagement, and says the analysis failed', () => {
    const m = model(
      assembleRead(read({ analytics: null, issues: [pipelineIssue({ code: 'analysis-unavailable', stage: 'calculating', severity: 'warning', message: 'The summary could not be calculated.' })] })),
    );
    expect(m.posting).toBeNull();
    expect(m.engagement).toBeNull();
    // The presenters look for this exact code to explain the gap.
    expect(m.problems).toEqual([{ severity: 'warning', code: 'analysis-failed', where: null, detail: 'The summary could not be calculated.', retryable: true }]);
    // What was read is still there.
    expect(m.collections.find((c) => c.nsid === 'app.bsky.feed.post')?.count.value).toBe(5);
  });

  it.each(['organising', 'calculating'] as const)('a crash while %s is an analysis failure, not a failed read', (stage) => {
    const m = model(assembleRead(read({ analytics: null, issues: [pipelineIssue({ stage })] })));
    expect(m.posting).toBeNull();
    expect(m.problems.map((p) => p.code)).toEqual(['analysis-failed']);
  });
});

describe('assembleRead: a read that failed completely (US-4.3)', () => {
  it('nothing readable and a read error gives failed, with the first error', () => {
    const outcome = assembleRead(
      read({
        registry: registry({ accounts: [{ ...registry().accounts[0]!, apps: [] }], complete: false, issues: [{ source: 'registry', code: 'http-error', severity: 'warning', message: "Couldn't list your apps", retryable: true }] }),
        adapters: adapters({
          issues: [readError(), readError({ message: 'second' })],
          coverage: [cov('(all)', 0, false, 'error')],
          complete: false,
        }),
        analytics: {
          ...analytics(),
          activity: { status: 'unknown', postCount: null, originals: 0, replies: 0, unknownReplyStatus: 0, undatedPosts: 0, byUtcDay: [] },
          coverage: { posts: [], engagement: [] },
        },
      }),
    );
    expect(outcome).toEqual({
      kind: 'failed',
      problem: { severity: 'error', code: 'http-error', where: null, detail: 'Your data server did not answer.', retryable: true },
    });
  });

  it('every collection failing is a failed read even when the repository was listed', () => {
    const outcome = assembleRead(
      read({
        adapters: adapters({
          issues: [readError({ collection: 'app.bsky.feed.post' })],
          coverage: [cov('app.bsky.feed.post', 0, false, 'error'), cov('app.bsky.feed.like', 0, false, 'error')],
          complete: false,
        }),
        analytics: null,
      }),
    );
    expect(outcome.kind).toBe('failed');
  });

  it('an error elsewhere does not fail a read whose repository was read and simply has nothing to count (US-4.4)', () => {
    // Found by the Checkpoint 1 review: the account directory is down, the data server answered.
    const directoryDown = readError({ source: 'atproto', message: 'DID document: server error 503.' });
    // As the real chain reports it: with no post collection read, analytics cannot state a post count.
    const noPosts: AnalyticsResult = {
      ...analytics(),
      activity: { status: 'unknown', postCount: null, originals: 0, replies: 0, unknownReplyStatus: 0, undatedPosts: 0, byUtcDay: [] },
      coverage: { posts: [], engagement: [] },
    };
    const emptyAccount = assembleRead(
      read({ registry: registry({ accounts: [{ ...registry().accounts[0]!, apps: [] }] }), adapters: adapters({ issues: [directoryDown], coverage: [], complete: false }), analytics: noPosts }),
    );
    expect(emptyAccount.kind).toBe('done');

    const unreadAppsOnly = assembleRead(
      read({
        registry: registry({ accounts: [{ ...registry().accounts[0]!, apps: [{ id: 'pub.leaflet', name: 'Leaflet', supported: false, collections: ['pub.leaflet.document'] }] }] }),
        adapters: adapters({ issues: [directoryDown], coverage: [], complete: false }),
        analytics: noPosts,
      }),
    );
    expect(unreadAppsOnly.kind).toBe('done');
    expect(model(unreadAppsOnly).problems.map((p) => p.detail)).toEqual(['DID document: server error 503.']);
  });

  it('the first ERROR is the stated reason, not an earlier warning', () => {
    const outcome = assembleRead(
      read({
        adapters: adapters({
          issues: [readError({ severity: 'warning', message: 'a warning' }), readError({ message: 'the error' })],
          coverage: [cov('app.bsky.feed.post', 0, false, 'error'), cov('app.bsky.feed.like', 0, false, 'error')],
          complete: false,
        }),
        analytics: null,
      }),
    );
    expect(outcome).toMatchObject({ kind: 'failed', problem: { detail: 'the error' } });
  });

  it('warnings alone never fail a read', () => {
    const outcome = assembleRead(
      read({ adapters: adapters({ issues: [readError({ severity: 'warning' })], coverage: [] }), analytics: null }),
    );
    expect(outcome.kind).toBe('done');
  });

  it('a result about a different account is refused (self-only)', () => {
    const outcome = assembleRead(read({ adapters: adapters({ subject: { did: 'did:plc:fixtureother0000000000001', handle: null, pdsUrl: null }, items: [] }) }));
    expect(outcome).toMatchObject({ kind: 'failed', problem: { code: 'session-mismatch', retryable: false } });
  });

  it('adapters that never ran give failed, with the pipeline issue as the reason', () => {
    const outcome = assembleRead(read({ registry: null, adapters: null, analytics: null, issues: [pipelineIssue({ stage: 'accounts' })] }));
    expect(outcome).toEqual({
      kind: 'failed',
      problem: { severity: 'error', code: 'stage-crashed', where: null, detail: 'Reading your public data stopped unexpectedly.', retryable: true },
    });
  });

  it('adapters that never ran: the reason is the first error, not an earlier warning', () => {
    const outcome = assembleRead(
      read({ adapters: null, analytics: null, issues: [pipelineIssue({ severity: 'warning', message: 'w' }), pipelineIssue({ message: 'e' })] }),
    );
    expect(outcome).toMatchObject({ kind: 'failed', problem: { detail: 'e' } });
  });

  it('adapters that never ran and no stated reason still give a failure', () => {
    expect(assembleRead(read({ adapters: null, analytics: null }))).toMatchObject({ kind: 'failed', problem: { code: 'unexpected', severity: 'error' } });
  });
});

// ---------------------------------------------------------------------------

const session: PipelineSession = {
  info: { status: 'signed-in', did: DID, handle: 'alice.fixture.test', pdsUrl: PDS, authServer: 'https://auth.fixture.test', scopes: ['atproto'], signedInAt: AT },
  fetch: (async () => new Response('{}')) as typeof fetch,
};

function loader(outcome: PipelineOutcome | (() => Promise<PipelineOutcome>), sessions: Record<string, PipelineSession | null> = { [DID]: session }) {
  const reads: { session: PipelineSession; opts: ReadOptions | undefined }[] = [];
  const port = createLoaderPort({
    getSession: (did) => sessions[did] ?? null,
    pipeline: {
      async read(s, opts) {
        reads.push({ session: s, opts });
        opts?.onStep?.({ id: 'accounts', index: 1, total: 4 });
        opts?.onStep?.({ id: 'calculating', index: 4, total: 4 });
        return typeof outcome === 'function' ? outcome() : outcome;
      },
    },
  });
  return { port, reads };
}

describe('createLoaderPort', () => {
  it("reads the account's own session and returns the assembled read", async () => {
    const { port, reads } = loader({ kind: 'done', read: read() });
    const controller = new AbortController();
    const steps: LoadStep[] = [];
    const outcome = await port.load(DID, controller.signal, (s) => steps.push(s));

    expect(model(outcome).did).toBe(DID);
    expect(reads).toHaveLength(1);
    expect(reads[0]!.session).toBe(session);
    expect(reads[0]!.opts?.signal).toBe(controller.signal);
    expect(steps).toEqual([{ id: 'accounts', index: 1, total: 4 }, { id: 'calculating', index: 4, total: 4 }]);
  });

  it('an account that is not signed in is never read (self-only)', async () => {
    const { port, reads } = loader({ kind: 'done', read: read() }, {});
    const outcome = await port.load(DID, new AbortController().signal, () => {});
    expect(outcome).toEqual({ kind: 'failed', problem: { severity: 'error', code: 'session-expired', where: null, detail: '', retryable: false } });
    expect(reads).toEqual([]);
    // The read-failed screen has words for it.
    expect(readProblemText({ code: 'session-expired', detail: '' })).toBe('Your session ended. Sign in again to continue.');
  });

  it('a session for a different account is never used (self-only)', async () => {
    const other: PipelineSession = { ...session, info: { ...session.info, did: 'did:plc:fixtureother0000000000001' } };
    const { port, reads } = loader({ kind: 'done', read: read() }, { [DID]: other });
    const outcome = await port.load(DID, new AbortController().signal, () => {});
    expect(outcome).toMatchObject({ kind: 'failed', problem: { code: 'session-expired' } });
    expect(reads).toEqual([]);
  });

  it('a cancelled pipeline read is cancelled', async () => {
    const { port } = loader({ kind: 'cancelled' });
    expect(await port.load(DID, new AbortController().signal, () => {})).toEqual({ kind: 'cancelled' });
  });

  it('a read that finishes after the signal was aborted is cancelled, not shown', async () => {
    const controller = new AbortController();
    const { port } = loader(async () => (controller.abort(), { kind: 'done', read: read() }));
    expect(await port.load(DID, controller.signal, () => {})).toEqual({ kind: 'cancelled' });
  });

  it('never rejects: a throwing pipeline or session lookup becomes a failure', async () => {
    const { port } = loader(async () => { throw new Error('boom'); });
    expect(await port.load(DID, new AbortController().signal, () => {})).toMatchObject({ kind: 'failed', problem: { code: 'unexpected', retryable: true } });

    const throwing = createLoaderPort({ getSession: () => { throw new Error('boom'); }, pipeline: { read: async () => ({ kind: 'cancelled' }) } });
    expect(await throwing.load(DID, new AbortController().signal, () => {})).toMatchObject({ kind: 'failed', problem: { code: 'unexpected' } });
  });
});
