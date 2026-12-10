// The whole read chain with the REAL modules: registry → adapters → normalize → analytics, run by
// the real pipeline, turned into page view models by the real ui. Only the network is fake.
// Assertions are on what the pages would say, not on internal shapes.
import { describe, expect, it } from 'vitest';
import { collect, createFixtureFetch, type FixtureScenario } from '../../src/adapters';
import { FIXTURE_DID, FIXTURE_HANDLE, FIXTURE_NOW, FIXTURE_PDS } from '../../src/adapters/fixtures/data';
import { analyze } from '../../src/analytics';
import { normalize } from '../../src/normalize';
import { createPipeline } from '../../src/pipeline';
import { loadAccounts } from '../../src/registry';
import { empty, typical } from '../support/accounts';
import { APPVIEW_ORIGIN, PLC_ORIGIN, createFakeNetwork, sessionFor, type FakeNetworkSpec } from '../support/fake-network';
import {
  createLoaderPort,
  presentAccounts,
  presentActivity,
  presentEngagement,
  presentOverview,
  presentPrivacy,
  presentReadEnded,
  type LoadOutcome,
  type LoadStep,
  type ReadModel,
} from '../../src/ui';

const ENDPOINTS = { plcDirectory: 'https://plc.directory', appView: 'https://public.api.bsky.app' };

/** Every string a view model would put on screen, in order. */
function words(view: unknown, out: string[] = []): string[] {
  if (typeof view === 'string') out.push(view);
  else if (view && typeof view === 'object') Object.values(view).forEach((v) => words(v, out));
  return out;
}

/** One signed-in account on a fake network, wired exactly as the app wires it. */
function app(scenario: FixtureScenario, hooks: { onRequest?: (url: string, n: number) => void } = {}) {
  const network = createFixtureFetch(scenario);
  const publicCalls: string[] = [];
  const sessionCalls: string[] = [];
  const record = (list: string[]): typeof fetch => (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    list.push(url);
    hooks.onRequest?.(url, publicCalls.length + sessionCalls.length);
    return network.fetch(input, init);
  };
  const session = {
    info: { status: 'signed-in' as const, did: FIXTURE_DID, handle: FIXTURE_HANDLE, pdsUrl: FIXTURE_PDS, authServer: 'https://auth.fixture.test', scopes: ['atproto'], signedInAt: FIXTURE_NOW },
    fetch: record(sessionCalls),
  };
  const pipeline = createPipeline({
    loadAccounts,
    // Retries wait between attempts; tests do not.
    collect: (request, opts) => collect(request, { ...opts, context: { ...opts?.context, sleep: async () => {} } }),
    normalize,
    analyze,
    endpoints: ENDPOINTS,
    fetch: record(publicCalls),
    now: () => new Date(FIXTURE_NOW),
  });
  const loader = createLoaderPort({ pipeline, getSession: (did) => (did === FIXTURE_DID ? session : null) });
  const steps: LoadStep[] = [];
  const load = (signal = new AbortController().signal) => loader.load(FIXTURE_DID, signal, (s) => steps.push(s));
  return { load, steps, publicCalls, sessionCalls };
}

function done(outcome: LoadOutcome): ReadModel[] {
  if (outcome.kind !== 'done') throw new Error(`expected a finished read, got ${outcome.kind}`);
  return [outcome.model];
}

describe('whole chain: a typical account', () => {
  it('fills every page from one read', async () => {
    const { load, steps } = app('typical');
    const reads = done(await load());

    expect(steps.map((s) => s.id)).toEqual(['accounts', 'reading', 'organising', 'calculating']);
    expect(reads[0]!.origin).toBe('live');

    const overview = presentOverview(reads).accounts[0]!;
    expect(overview.identity.handle).toBe(FIXTURE_HANDLE);
    expect(overview.records.totalText).toBe('136 public records');
    expect(overview.posting.headline).toBe('60 posts and replies');
    expect(overview.posting.breakdown).toBe('51 original posts, 9 replies');
    expect(overview.coverage.text).toBe('All 6 kinds of records were read completely.');

    const engagement = words(presentEngagement(reads).accounts[0]);
    expect(engagement).toContain('1,268');
    expect(engagement).toContain('60 of 60 posts read had a known like count');

    const privacy = words(presentPrivacy(reads).accounts[0]);
    expect(privacy).toContain('Your repository has public records of 7 kinds.');
    expect(privacy).toContain('alice-old.fixture.test (from 2025-03-01 12:00 UTC)');

    expect(words(presentActivity(reads).accounts[0])).toContain('Posts published');

    const accounts = words(presentAccounts(reads).accounts[0]);
    expect(accounts).toContain('No problems were reported.');
    // An app SocialLens does not analyse is listed as not read, never as zero.
    expect(accounts.join(' | ')).toContain('Document records | site.standard.document | Not read | Not read');
  });

  it('names the servers it contacted', async () => {
    const reads = done(await app('typical').load());
    expect(reads[0]!.contacted.map((s) => s.origin)).toEqual([FIXTURE_PDS, ENDPOINTS.plcDirectory, ENDPOINTS.appView]);
  });
});

describe('whole chain: credentials stay on the account’s own server', () => {
  it('the session fetch is used only for the data server; public services get the public fetch', async () => {
    const { load, sessionCalls, publicCalls } = app('typical');
    await load();

    expect(sessionCalls.length).toBeGreaterThan(0);
    expect(sessionCalls.filter((u) => new URL(u).origin !== FIXTURE_PDS)).toEqual([]);
    expect(publicCalls.some((u) => u.startsWith(ENDPOINTS.appView))).toBe(true);
    expect(publicCalls.some((u) => u.startsWith(ENDPOINTS.plcDirectory))).toBe(true);
  });

  it('makes only GET-style reads: no request carries a body', async () => {
    const network = createFixtureFetch('typical');
    const bodies: unknown[] = [];
    const spy: typeof fetch = (input, init) => (bodies.push(init?.body, init?.method), network.fetch(input, init));
    const session = { info: { status: 'signed-in' as const, did: FIXTURE_DID, handle: FIXTURE_HANDLE, pdsUrl: FIXTURE_PDS, authServer: 'https://auth.fixture.test', scopes: ['atproto'], signedInAt: FIXTURE_NOW }, fetch: spy };
    const pipeline = createPipeline({ loadAccounts, collect, normalize, analyze, endpoints: ENDPOINTS, fetch: spy });
    await pipeline.read(session);
    expect(bodies.filter((b) => b !== undefined && b !== null && b !== 'GET')).toEqual([]);
  });
});

describe('whole chain: an empty account', () => {
  it('says there is nothing yet, without errors and without inventing numbers', async () => {
    const reads = done(await app('empty').load());
    const overview = presentOverview(reads).accounts[0]!;
    expect(overview.records.totalText).toBe('No public records yet');
    expect(overview.coverage.text).toBe('There were no records to read.');
    expect(words(presentAccounts(reads).accounts[0])).toContain('No problems were reported.');
    // Known gap (plan open question 1): with no post collection to read, the post count is
    // reported as unknown rather than a confirmed zero. This pins today's honest-but-vague wording.
    expect(overview.posting.headline).toBe('Unknown');
  });
});

describe.each(['appview-down', 'rate-limited'] as const)('whole chain: the public index is unavailable (%s)', (scenario) => {
  it('keeps the posts that were read and marks every engagement number unknown, never zero', async () => {
    const reads = done(await app(scenario).load());

    expect(presentOverview(reads).accounts[0]!.posting.headline).toBe('60 posts and replies');

    const metrics = presentEngagement(reads).accounts[0]!;
    const text = words(metrics);
    expect(text).toContain('0 of 60 posts read had a known like count');
    expect(text.filter((t) => t === 'Unknown').length).toBeGreaterThanOrEqual(8); // total + per-post, four metrics
    expect(text).not.toContain('0');
    expect(text).toContain('This could not be read. Try "Read again" on the Accounts page.');

    // The problem is shown on the Accounts page.
    expect(words(presentAccounts(reads).accounts[0])).not.toContain('No problems were reported.');
  });
});

describe('whole chain: the account’s data server is down', () => {
  it('is a failed read with the reason and a way to retry, not a page of unknowns (US-4.3)', async () => {
    const outcome = await app('pds-down').load();
    expect(outcome.kind).toBe('failed');
    if (outcome.kind !== 'failed') return;
    expect(outcome.problem.retryable).toBe(true);
    expect(words(presentReadEnded({ status: 'failed', problem: outcome.problem }))).toEqual([
      'The read did not finish',
      'Nothing was kept from this attempt.',
      'describe repo: server error 503.',
      'Try again',
    ]);
  });
});

describe('whole chain: cancel', () => {
  it('cancelling during the network stage stops the read and the requests', async () => {
    const controller = new AbortController();
    let atCancel = -1;
    const run = app('typical', {
      onRequest: (_url, n) => {
        if (n === 4) {
          controller.abort();
          atCancel = n;
        }
      },
    });
    const outcome = await run.load(controller.signal);

    expect(outcome).toEqual({ kind: 'cancelled' });
    const total = run.publicCalls.length + run.sessionCalls.length;
    expect(atCancel).toBe(4);
    // A full read makes 14 requests. This one stops at the request where it was cancelled.
    expect(total).toBe(4);
    expect(run.steps.map((s) => s.id)).not.toContain('organising');
  });

  it('a read cancelled before it starts makes no request at all', async () => {
    const controller = new AbortController();
    controller.abort();
    const run = app('typical');
    expect(await run.load(controller.signal)).toEqual({ kind: 'cancelled' });
    expect(run.publicCalls.length + run.sessionCalls.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// The same chain on the account generator (tests/support), for cases the adapters' fixtures
// cannot express.
// ---------------------------------------------------------------------------

async function readGenerated(spec: FakeNetworkSpec): Promise<LoadOutcome> {
  const network = createFakeNetwork(spec);
  const did = spec.accounts[0]!.did;
  const session = sessionFor(network, did);
  const pipeline = createPipeline({
    loadAccounts,
    collect: (request, opts) => collect(request, { ...opts, context: { ...opts?.context, sleep: async () => {} } }),
    normalize,
    analyze,
    endpoints: { plcDirectory: PLC_ORIGIN, appView: APPVIEW_ORIGIN },
    fetch: network.fetch,
    now: () => new Date(FIXTURE_NOW),
  });
  return createLoaderPort({ pipeline, getSession: () => session }).load(did, new AbortController().signal, () => {});
}

describe('whole chain: the account directory is down but the data server answers (US-4.4)', () => {
  // Found by the Checkpoint 1 review: the same outage must not give a dashboard for one account
  // and a Failed screen for another just because the second has nothing SocialLens counts.
  const plcDown = (spec: FakeNetworkSpec): FakeNetworkSpec => ({ ...spec, failures: { ...spec.failures, plcDown: true } });

  it('a typical account still shows what was read', async () => {
    const reads = done(await readGenerated(plcDown(typical)));
    expect(presentOverview(reads).accounts[0]!.records.totalText).toBe('136 public records');
    expect(words(presentAccounts(reads).accounts[0])).not.toContain('No problems were reported.');
  });

  it('an empty account is still a finished read', async () => {
    const reads = done(await readGenerated(plcDown(empty)));
    expect(presentOverview(reads).accounts[0]!.coverage.text).toBe('There were no records to read.');
  });

  it('an account with only records SocialLens does not read is a finished read, and is not called empty', async () => {
    const account = { ...empty.accounts[0]!, collections: { 'pub.leaflet.document': 3 } };
    const reads = done(await readGenerated(plcDown({ ...empty, accounts: [account] })));
    const records = presentOverview(reads).accounts[0]!.records;
    expect(records.totalText).toBe('Not counted');
    expect(words(presentPrivacy(reads).accounts[0]).join(' | ')).toContain('pub.leaflet.document');
  });
});
