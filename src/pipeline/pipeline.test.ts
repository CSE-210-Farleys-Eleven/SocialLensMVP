// Offline tests for the pipeline's wiring, with fake stages (the boundary rule applies to tests too).
// The real modules run together in tests/integration/.
import { describe, expect, it } from 'vitest';
import { createPipeline } from './index';
import type { PipelineDeps, PipelineSession, PipelineStep } from './contract';
import type { AdapterRequest, AdapterResult } from '../adapters/contract';
import type { AnalyticsResult } from '../analytics/contract';
import type { NormalizeResult } from '../normalize/contract';
import type { AccountsRegistryOutput } from '../registry/contract';

// ---------- fake identities (fixture names only) ----------

const DID = 'did:plc:fixtureself';
const PDS = 'https://pds.fixture.test';
const ENDPOINTS = { plcDirectory: 'https://plc.fixture.test', appView: 'https://appview.fixture.test' };
const CLOCK = () => new Date('2026-01-01T00:00:00.000Z');

const sessionFetch = (async () => new Response('{}')) as typeof fetch;
const publicFetch = (async () => new Response('{}')) as typeof fetch;

const session: PipelineSession = {
  info: {
    status: 'signed-in',
    did: DID,
    handle: 'alice.fixture.test',
    pdsUrl: PDS,
    authServer: 'https://auth.fixture.test',
    scopes: ['atproto'],
    signedInAt: '2026-01-01T00:00:00.000Z',
  },
  fetch: sessionFetch,
};

// ---------- fake stage outputs ----------

const request: AdapterRequest = {
  subject: { did: DID, handle: 'alice.fixture.test', pdsUrl: PDS },
  collections: ['app.bsky.feed.post'],
  session: { did: DID, fetch: sessionFetch },
};

const registryOutput: AccountsRegistryOutput = {
  schemaVersion: 1,
  generatedAt: '2026-01-01T00:00:00.000Z',
  accounts: [
    {
      did: DID,
      handle: 'alice.fixture.test',
      pdsUrl: PDS,
      verification: 'self',
      apps: [{ id: 'app.bsky', name: 'Bluesky', supported: true, collections: ['app.bsky.feed.post'] }],
      request,
    },
  ],
  issues: [],
  complete: true,
  timingsMs: { total: 0 },
};

const adapterResult: AdapterResult = {
  schemaVersion: 1,
  subject: { did: DID, handle: 'alice.fixture.test', pdsUrl: PDS },
  fetchedAt: '2026-01-01T00:00:00.000Z',
  items: [],
  issues: [],
  coverage: [{ source: 'atproto', collection: 'app.bsky.feed.post', fetched: 0, complete: true }],
  adapters: ['atproto', 'bluesky'],
  complete: true,
};

const normalized: NormalizeResult = { fetchedAt: adapterResult.fetchedAt, posts: [], coverage: adapterResult.coverage };

const metric = { status: 'complete' as const, total: 0, average: null, measuredPosts: 0 };
const analytics: AnalyticsResult = {
  fetchedAt: adapterResult.fetchedAt,
  activity: { status: 'complete', postCount: 0, originals: 0, replies: 0, unknownReplyStatus: 0, undatedPosts: 0, byUtcDay: [] },
  engagement: { likeCount: metric, replyCount: metric, repostCount: metric, quoteCount: metric },
  coverage: { posts: [], engagement: [] },
};

/** Deps that record every call, with each stage overridable. */
function fakes(overrides: Partial<PipelineDeps> = {}) {
  const calls: { stage: string; args: unknown[] }[] = [];
  const deps: PipelineDeps = {
    loadAccounts: async (...args) => (calls.push({ stage: 'loadAccounts', args }), registryOutput),
    collect: async (...args) => (calls.push({ stage: 'collect', args }), adapterResult),
    normalize: (...args) => (calls.push({ stage: 'normalize', args }), normalized),
    analyze: async (...args) => (calls.push({ stage: 'analyze', args }), analytics),
    endpoints: ENDPOINTS,
    fetch: publicFetch,
    now: CLOCK,
    ...overrides,
  };
  return { deps, calls, stages: () => calls.map((c) => c.stage) };
}

describe('pipeline.read: the happy path', () => {
  it('runs the four stages in order and hands each the previous output', async () => {
    const { deps, calls, stages } = fakes();
    const outcome = await createPipeline(deps).read(session);

    expect(stages()).toEqual(['loadAccounts', 'collect', 'normalize', 'analyze']);
    expect(calls[0]!.args[0]).toBe(session);
    expect(calls[1]!.args[0]).toEqual(request);
    expect(calls[2]!.args[0]).toBe(adapterResult);
    expect(calls[3]!.args[0]).toBe(normalized);
    expect(outcome).toEqual({
      kind: 'done',
      read: {
        schemaVersion: 1,
        did: DID,
        startedAt: '2026-01-01T00:00:00.000Z',
        finishedAt: '2026-01-01T00:00:00.000Z',
        registry: { ...registryOutput, accounts: [{ did: DID, handle: 'alice.fixture.test', pdsUrl: PDS, verification: 'self', apps: registryOutput.accounts[0]!.apps }] },
        adapters: adapterResult,
        analytics,
        endpoints: ENDPOINTS,
        issues: [],
      },
    });
  });

  it('reports the four steps, in order, as each stage starts', async () => {
    const steps: PipelineStep[] = [];
    const seen: string[] = [];
    const { deps } = fakes({
      loadAccounts: async () => (seen.push(`accounts@${steps.length}`), registryOutput),
      collect: async () => (seen.push(`reading@${steps.length}`), adapterResult),
    });
    await createPipeline(deps).read(session, { onStep: (s) => steps.push(s) });

    expect(steps).toEqual([
      { id: 'accounts', index: 1, total: 4 },
      { id: 'reading', index: 2, total: 4 },
      { id: 'organising', index: 3, total: 4 },
      { id: 'calculating', index: 4, total: 4 },
    ]);
    // Each step is announced before its stage runs.
    expect(seen).toEqual(['accounts@1', 'reading@2']);
  });

  it('passes the public fetch, clock, endpoints and cancel signal to the stages that take them', async () => {
    const { deps, calls } = fakes();
    const controller = new AbortController();
    await createPipeline(deps).read(session, { signal: controller.signal });

    expect(calls[0]!.args[1]).toEqual({ fetch: publicFetch, now: CLOCK, signal: controller.signal });
    expect(calls[1]!.args[1]).toEqual({ context: { fetch: publicFetch, now: CLOCK, signal: controller.signal, endpoints: ENDPOINTS } });
    expect(calls[3]!.args[1]).toBe(controller.signal);
  });

  it('leaves fetch and clock to the modules when none are injected', async () => {
    const { deps, calls } = fakes({ fetch: undefined, now: undefined });
    const outcome = await createPipeline(deps).read(session);

    expect(calls[0]!.args[1]).toEqual({});
    expect(calls[1]!.args[1]).toEqual({ context: { endpoints: ENDPOINTS } });
    expect(outcome.kind === 'done' && Number.isFinite(Date.parse(outcome.read.startedAt))).toBe(true);
  });

  it('copies adapter options into the registry call, which builds the request', async () => {
    const { deps, calls } = fakes({ adapterOptions: { maxRecordsPerCollection: 200 } });
    await createPipeline(deps).read(session);
    expect(calls[0]!.args[1]).toMatchObject({ adapterOptions: { maxRecordsPerCollection: 200 } });
  });
});

describe('pipeline.read: output is plain JSON', () => {
  it('contains no functions: the session fetch never leaves the pipeline', async () => {
    const outcome = await createPipeline(fakes().deps).read(session);
    expect(JSON.parse(JSON.stringify(outcome))).toEqual(outcome);
    const hasFunction = (v: unknown): boolean =>
      typeof v === 'function' || (typeof v === 'object' && v !== null && Object.values(v).some(hasFunction));
    expect(hasFunction(outcome)).toBe(false);
  });
});

describe('pipeline.read: self-only', () => {
  it('reads nothing when the registry has no entry for the session account', async () => {
    const other = { ...registryOutput, accounts: [{ ...registryOutput.accounts[0]!, did: 'did:plc:fixtureother' }] };
    const { deps, stages } = fakes({ loadAccounts: async () => other });
    const outcome = await createPipeline(deps).read(session);

    expect(stages()).toEqual([]); // loadAccounts was overridden; no later stage ran
    expect(outcome).toMatchObject({
      kind: 'done',
      read: { adapters: null, analytics: null, issues: [{ source: 'pipeline', code: 'account-missing', stage: 'accounts', severity: 'error' }] },
    });
    // The other account's entry is not passed on.
    expect(outcome.kind === 'done' && outcome.read.registry?.accounts).toEqual([]);
  });
});

describe('pipeline.read: cancel', () => {
  it('returns cancelled without calling anything when the signal is already aborted', async () => {
    const { deps, stages } = fakes();
    const controller = new AbortController();
    controller.abort();
    expect(await createPipeline(deps).read(session, { signal: controller.signal })).toEqual({ kind: 'cancelled' });
    expect(stages()).toEqual([]);
  });

  it.each([
    ['accounts', ['loadAccounts']],
    ['reading', ['loadAccounts', 'collect']],
    ['organising', ['loadAccounts', 'collect', 'normalize']],
    ['calculating', ['loadAccounts', 'collect', 'normalize', 'analyze']],
  ] as const)('aborting during "%s" returns cancelled and runs no later stage', async (step, expected) => {
    const { deps, stages } = fakes();
    const controller = new AbortController();
    const outcome = await createPipeline(deps).read(session, {
      signal: controller.signal,
      onStep: (s) => { if (s.id === step) controller.abort(); },
    });
    // The stage that was starting still runs (it receives the aborted signal); nothing after it does.
    expect(stages()).toEqual(expected);
    expect(outcome).toEqual({ kind: 'cancelled' });
  });
});

describe('pipeline.read: never rejects', () => {
  it('a crashing registry gives a done read with nothing in it and one issue', async () => {
    const { deps, stages } = fakes({ loadAccounts: async () => { throw new Error('boom token=secret'); } });
    const outcome = await createPipeline(deps).read(session);

    expect(stages()).toEqual([]);
    expect(outcome).toMatchObject({
      kind: 'done',
      read: { registry: null, adapters: null, analytics: null, issues: [{ code: 'stage-crashed', stage: 'accounts', severity: 'error', retryable: true }] },
    });
    // The thrown message is not passed on: it is not ours to vouch for.
    expect(JSON.stringify(outcome)).not.toContain('secret');
  });

  it('crashing adapters keep the registry output', async () => {
    const { deps } = fakes({ collect: async () => { throw new Error('boom'); } });
    const outcome = await createPipeline(deps).read(session);
    expect(outcome).toMatchObject({
      kind: 'done',
      read: { registry: { complete: true }, adapters: null, analytics: null, issues: [{ code: 'stage-crashed', stage: 'reading' }] },
    });
  });

  it('a crashing normalize keeps what was read', async () => {
    const { deps, stages } = fakes({ normalize: () => { throw new Error('boom'); } });
    const outcome = await createPipeline(deps).read(session);
    expect(stages()).toEqual(['loadAccounts', 'collect']);
    expect(outcome).toMatchObject({
      kind: 'done',
      read: { adapters: adapterResult, analytics: null, issues: [{ code: 'stage-crashed', stage: 'organising' }] },
    });
  });

  it('crashing analytics keep what was read', async () => {
    const { deps } = fakes({ analyze: async () => { throw new Error('boom'); } });
    const outcome = await createPipeline(deps).read(session);
    expect(outcome).toMatchObject({
      kind: 'done',
      read: { adapters: adapterResult, analytics: null, issues: [{ code: 'stage-crashed', stage: 'calculating' }] },
    });
  });

  it('analytics returning null is reported as unavailable, not as a crash', async () => {
    const { deps } = fakes({ analyze: async () => null });
    const outcome = await createPipeline(deps).read(session);
    expect(outcome).toMatchObject({
      kind: 'done',
      read: { adapters: adapterResult, analytics: null, issues: [{ code: 'analysis-unavailable', stage: 'calculating', severity: 'warning', retryable: true }] },
    });
  });

  it('accepts a synchronous analyze', async () => {
    const { deps } = fakes({ analyze: () => analytics });
    const outcome = await createPipeline(deps).read(session);
    expect(outcome).toMatchObject({ kind: 'done', read: { analytics, issues: [] } });
  });

  it('a throwing onStep listener does not stop the read', async () => {
    const outcome = await createPipeline(fakes().deps).read(session, { onStep: () => { throw new Error('listener'); } });
    expect(outcome).toMatchObject({ kind: 'done', read: { analytics, issues: [] } });
  });
});

describe('pipeline.read: never rejects, even when a dependency breaks its own contract', () => {
  it.each([undefined, null, {}, { accounts: 'nope' }])('a malformed registry output (%j) is a crashed stage', async (bad) => {
    const { deps, stages } = fakes({ loadAccounts: async () => bad as never });
    const outcome = await createPipeline(deps).read(session);
    expect(stages()).toEqual([]);
    expect(outcome).toMatchObject({ kind: 'done', read: { registry: null, adapters: null, issues: [{ code: 'stage-crashed', stage: 'accounts' }] } });
  });

  it('a throwing clock does not reject', async () => {
    const { deps } = fakes({ now: () => { throw new Error('clock'); } });
    const outcome = await createPipeline(deps).read(session);
    expect(outcome.kind).toBe('done');
    expect(outcome.kind === 'done' && Number.isFinite(Date.parse(outcome.read.startedAt))).toBe(true);
    expect(outcome.kind === 'done' && Number.isFinite(Date.parse(outcome.read.finishedAt))).toBe(true);
  });

  it('a missing session does not reject', async () => {
    const { deps, stages } = fakes();
    const outcome = await createPipeline(deps).read(null as never);
    expect(stages()).toEqual([]);
    expect(outcome).toMatchObject({ kind: 'done', read: { did: '', adapters: null, issues: [{ code: 'stage-crashed', stage: 'accounts' }] } });
  });

  it('analytics resolving nothing at all is reported as unavailable', async () => {
    const { deps } = fakes({ analyze: async () => undefined as never });
    const outcome = await createPipeline(deps).read(session);
    expect(outcome).toMatchObject({ kind: 'done', read: { analytics: null, issues: [{ code: 'analysis-unavailable' }] } });
    expect(outcome.kind === 'done' && outcome.read.analytics).toBeNull();
  });

  it('a missing account cannot be fixed by retrying', async () => {
    const { deps } = fakes({ loadAccounts: async () => ({ ...registryOutput, accounts: [] }) });
    const outcome = await createPipeline(deps).read(session);
    expect(outcome).toMatchObject({ kind: 'done', read: { issues: [{ code: 'account-missing', retryable: false }] } });
  });
});
