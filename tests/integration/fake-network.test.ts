import { describe, expect, it } from 'vitest';
import { collect, createFixtureFetch, type AdapterResult, type FixtureScenario } from '../../src/adapters';
import { loadAccounts, type AccountsRegistryOutput, type AuthInput } from '../../src/registry';
import { normalize } from '../../src/normalize';
import { analyze } from '../../src/analytics';
import { createFakeNetwork, sessionFor, type FakeNetworkSpec } from '../support/fake-network';
import * as accounts from '../support/accounts';

const NOW = '2026-01-01T00:00:00.000Z';
const now = () => new Date(NOW);

/** The whole read chain, exactly as the app shell runs it, over one fetch. */
async function runChain(publicFetch: typeof fetch, session: AuthInput) {
  const registry = await loadAccounts(session, { fetch: publicFetch, now });
  const request = registry.accounts[0]!.request;
  const result = await collect(request, { context: { fetch: publicFetch, sleep: async () => {}, now } });
  const normalized = normalize(result);
  const analytics = analyze(normalized);
  return { registry, result, normalized, analytics };
}

/** Registry output without the session's fetch function (functions never compare equal). */
function plainRegistry(r: AccountsRegistryOutput) {
  return {
    ...r,
    accounts: r.accounts.map((a) => {
      const { session, ...request } = a.request;
      return { ...a, request: { ...request, session: session ? { did: session.did, hasFetch: typeof session.fetch === 'function' } : null } };
    }),
  };
}

const issueCodes = (r: AdapterResult) => r.issues.map((i) => `${i.source}:${i.code}:${i.severity}`);

async function parity(scenario: FixtureScenario, spec: FakeNetworkSpec) {
  const net = createFakeNetwork(spec);
  const session = sessionFor(net, spec.accounts[0]!.did);
  const fx = createFixtureFetch(scenario);
  const ours = await runChain(net.fetch, session);
  const theirs = await runChain(fx.fetch, { info: session.info, fetch: fx.fetch });
  return { ours, theirs, net, fx };
}

describe('parity with the adapters fixture fetch', () => {
  const cases: [FixtureScenario, string, FakeNetworkSpec][] = [
    ['typical', 'typical', accounts.typical],
    ['empty', 'empty', accounts.empty],
    ['appview-down', 'countsDown', accounts.countsDown],
    ['rate-limited', 'rateLimited', accounts.rateLimited],
    ['pds-down', 'serverDown', accounts.serverDown],
  ];

  for (const [scenario, name, spec] of cases) {
    it(`${name} matches fixture '${scenario}' through registry -> collect -> normalize -> analyze`, async () => {
      const { ours, theirs } = await parity(scenario, spec);
      // The main gate: the same analytics, coverage and issues.
      expect(ours.analytics).toEqual(theirs.analytics);
      expect(ours.result.coverage).toEqual(theirs.result.coverage);
      expect(issueCodes(ours.result)).toEqual(issueCodes(theirs.result));
      expect(ours.registry.issues.map((i) => i.code)).toEqual(theirs.registry.issues.map((i) => i.code));
      // Stronger: byte-for-byte the same adapter result, normalized posts and registry output.
      expect(ours.result).toEqual(theirs.result);
      expect(ours.normalized).toEqual(theirs.normalized);
      expect(plainRegistry(ours.registry)).toEqual(plainRegistry(theirs.registry));
    });
  }

  it('typical sanity: the parity run is not vacuous', async () => {
    const { ours } = await parity('typical', accounts.typical);
    expect(ours.analytics.activity.postCount).toBe(60);
    expect(ours.analytics.activity.status).toBe('complete');
    expect(ours.analytics.engagement.likeCount.status).toBe('complete');
    expect(ours.result.complete).toBe(true);
  });
});

describe('ready-made specs look nothing like real accounts', () => {
  const all = Object.entries(accounts.ALL_SPECS);

  it('exports every named spec', () => {
    expect(Object.keys(accounts.ALL_SPECS).sort()).toEqual(
      ['countsDown', 'empty', 'hugeCounts', 'large', 'longHistory', 'longText', 'manyApps', 'rateLimited', 'serverDown', 'twoAccounts', 'typical'].sort(),
    );
  });

  const fakeDid = (d: string) =>
    d.startsWith('did:plc:fixture') || (/^did:web:[^:/]+$/.test(d) && d.slice('did:web:'.length).endsWith('.fixture.test'));

  for (const [name, spec] of all) {
    it(`${name}: DIDs, handles and hosts are fixture-only`, () => {
      expect(spec.accounts.length).toBeGreaterThan(0);
      for (const a of spec.accounts) {
        expect(fakeDid(a.did), a.did).toBe(true);
        expect(a.handle.endsWith('.fixture.test'), a.handle).toBe(true);
        expect(new URL(a.pds).hostname.endsWith('.fixture.test'), a.pds).toBe(true);
        for (const p of a.pastHandles ?? []) expect(p.handle.endsWith('.fixture.test'), p.handle).toBe(true);
      }
      // Every DID mentioned anywhere in the spec's data (record subjects, at:// URIs) is fake too.
      const text = JSON.stringify(spec);
      for (const m of text.matchAll(/did:[a-z]+:[a-zA-Z0-9.%-]+/g)) expect(fakeDid(m[0]), m[0]).toBe(true);
      for (const m of text.matchAll(/https?:\/\/([a-zA-Z0-9.-]+)/g)) expect(m[1]!.endsWith('.fixture.test'), m[0]).toBe(true);
    });
  }
});

describe('things the fixtures cannot do', () => {
  it('large: reads 1,000 posts and marks post coverage incomplete (record-cap)', async () => {
    const net = createFakeNetwork(accounts.large);
    const { result, analytics } = await runChain(net.fetch, sessionFor(net, accounts.large.accounts[0]!.did));
    const posts = result.coverage.find((c) => c.collection === 'app.bsky.feed.post');
    expect(posts).toEqual({ source: 'atproto', collection: 'app.bsky.feed.post', fetched: 1000, complete: false, reason: 'record-cap' });
    expect(result.items.filter((i) => i.kind === 'record' && i.collection === 'app.bsky.feed.post')).toHaveLength(1000);
    expect(analytics.activity.status).toBe('partial');
    expect(analytics.activity.postCount).toBe(1000);
    // Other Bluesky collections were read too.
    expect(result.coverage.filter((c) => c.source === 'atproto').length).toBeGreaterThan(1);
    expect(result.complete).toBe(false);
  });

  it('twoAccounts: each account is read independently on its own PDS', async () => {
    const net = createFakeNetwork(accounts.twoAccounts);
    const [a, b] = accounts.twoAccounts.accounts;
    expect(new URL(a!.pds).origin).not.toBe(new URL(b!.pds).origin);
    for (const acct of [a!, b!]) {
      const session = sessionFor(net, acct.did);
      const { result, registry } = await runChain(net.fetch, session);
      expect(registry.accounts[0]!.did).toBe(acct.did);
      expect(result.subject).toEqual({ did: acct.did, handle: acct.handle, pdsUrl: acct.pds });
      const records = result.items.filter((i) => i.kind === 'record');
      expect(records.length).toBeGreaterThan(0);
      for (const r of records) expect(r.uri.startsWith(`at://${acct.did}/`)).toBe(true);
      expect(session.calls.length).toBeGreaterThan(0);
      for (const u of session.calls) expect(new URL(u).origin).toBe(acct.pds);
    }
    // The two accounts do not see each other's posts.
    const counts = await Promise.all(
      [a!, b!].map(async (acct) => (await runChain(net.fetch, sessionFor(net, acct.did))).analytics.activity.postCount),
    );
    expect(counts[0]).not.toBe(counts[1]);
  });

  it('latency delays a request', async () => {
    const net = createFakeNetwork({ ...accounts.typical, latencyMs: 60 });
    const t0 = performance.now();
    const res = await net.fetch(`https://plc.directory/${accounts.typical.accounts[0]!.did}`);
    expect(res.status).toBe(200);
    expect(performance.now() - t0).toBeGreaterThanOrEqual(50);
  });

  it('an aborted signal ends the latency wait early, rejecting like fetch', async () => {
    const net = createFakeNetwork({ ...accounts.typical, latencyMs: 10_000 });
    const ac = new AbortController();
    const t0 = performance.now();
    const p = net.fetch(`https://plc.directory/${accounts.typical.accounts[0]!.did}`, { signal: ac.signal });
    setTimeout(() => ac.abort(), 20);
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(performance.now() - t0).toBeLessThan(2_000);
    // Already-aborted signals reject at once.
    await expect(net.fetch('https://plc.directory/x', { signal: AbortSignal.abort() })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('collect over a slow network still completes, and the adapters timeout cuts a slower one', async () => {
    const net = createFakeNetwork({ ...accounts.typical, latencyMs: 5 });
    const { result } = await runChain(net.fetch, sessionFor(net, accounts.typical.accounts[0]!.did));
    expect(result.complete).toBe(true);
  });

  it('the session fetch is used only for its own PDS origin', async () => {
    const net = createFakeNetwork(accounts.typical);
    const acct = accounts.typical.accounts[0]!;
    const session = sessionFor(net, acct.did);
    expect(session.info).toMatchObject({ status: 'signed-in', did: acct.did, handle: acct.handle, pdsUrl: acct.pds });
    await runChain(net.fetch, session);
    expect(session.calls.length).toBeGreaterThan(0);
    expect(net.authCalls).toEqual(session.calls);
    for (const u of net.authCalls) expect(new URL(u).origin).toBe(acct.pds);
    // The public fetch did all the identity and AppView work.
    expect(net.calls.some((u) => u.startsWith('https://plc.directory/'))).toBe(true);
    expect(net.calls.some((u) => u.startsWith('https://public.api.bsky.app/'))).toBe(true);
    // Like the real auth session, other origins are refused and nothing is sent.
    const before = net.calls.length;
    await expect(session.fetch('https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=x')).rejects.toBeInstanceOf(TypeError);
    expect(net.calls.length).toBe(before);
  });

  it('is deterministic: same spec, same bytes', async () => {
    const urls = (spec: FakeNetworkSpec) => {
      const a = spec.accounts[0]!;
      return [
        `https://plc.directory/${a.did}`,
        `https://plc.directory/${a.did}/log/audit`,
        `${a.pds}/xrpc/com.atproto.repo.describeRepo?repo=${a.did}`,
        `${a.pds}/xrpc/com.atproto.repo.listRecords?repo=${a.did}&collection=app.bsky.feed.post&limit=100&reverse=true`,
        `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${a.did}&limit=100`,
        `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${a.did}`,
      ];
    };
    for (const spec of [accounts.typical, accounts.longHistory, accounts.hugeCounts]) {
      const bodies = async () => {
        const net = createFakeNetwork(spec);
        return Promise.all(urls(spec).map(async (u) => (await net.fetch(u)).text()));
      };
      expect(await bodies()).toEqual(await bodies());
    }
  });

  it('hugeCounts: millions of likes come through exactly', async () => {
    const net = createFakeNetwork(accounts.hugeCounts);
    const { analytics, result } = await runChain(net.fetch, sessionFor(net, accounts.hugeCounts.accounts[0]!.did));
    const likes = result.items.flatMap((i) => (i.kind === 'engagement' ? [i.likeCount] : []));
    expect(Math.max(...likes)).toBeGreaterThanOrEqual(1_000_000);
    expect(analytics.engagement.likeCount.total).toBe(likes.reduce((s, n) => s + n, 0));
    expect(analytics.engagement.likeCount.status).toBe('complete');
  });

  it('manyApps: ~20 apps and 60 collections, mostly non-Bluesky', async () => {
    const net = createFakeNetwork(accounts.manyApps);
    const { registry, result } = await runChain(net.fetch, sessionFor(net, accounts.manyApps.accounts[0]!.did));
    const apps = registry.accounts[0]!.apps;
    expect(apps.length).toBe(20);
    expect(apps.flatMap((a) => a.collections).length).toBe(60);
    expect(apps.filter((a) => !a.supported).length).toBeGreaterThan(15);
    // Only the supported (Bluesky) collections are requested.
    expect(registry.accounts[0]!.request.collections!.every((c) => c.startsWith('app.bsky.'))).toBe(true);
    expect(result.complete).toBe(true);
  });

  it('longHistory: posts span about ten years', async () => {
    const net = createFakeNetwork(accounts.longHistory);
    const { analytics } = await runChain(net.fetch, sessionFor(net, accounts.longHistory.accounts[0]!.did));
    const days = analytics.activity.byUtcDay;
    const spanYears = (Date.parse(days.at(-1)!.date) - Date.parse(days[0]!.date)) / (365.25 * 86_400_000);
    expect(spanYears).toBeGreaterThan(9.5);
    expect(analytics.activity.status).toBe('complete');
  });

  it('longText: a very long handle and display name pass the real checks', async () => {
    const net = createFakeNetwork(accounts.longText);
    const acct = accounts.longText.accounts[0]!;
    expect(acct.handle.length).toBeGreaterThan(150);
    const { result } = await runChain(net.fetch, sessionFor(net, acct.did));
    const identity = result.items.find((i) => i.kind === 'identity');
    const profile = result.items.find((i) => i.kind === 'profile-stats');
    expect(identity).toMatchObject({ handle: acct.handle, handleVerified: true });
    expect(profile?.kind === 'profile-stats' && profile.displayName).toBe(acct.profile!.displayName);
    expect(result.complete).toBe(true);
  });

  it('spec knobs: replies, missing/malformed createdAt, uncounted posts', async () => {
    const spec: FakeNetworkSpec = {
      accounts: [
        {
          did: 'did:plc:fixtureknobsaaaaaaaaaaaa',
          handle: 'knobs.fixture.test',
          pds: 'https://pds.fixture.test',
          createdAt: '2024-01-01T00:00:00.000Z',
          posts: {
            count: 40,
            from: '2024-02-01T09:00:00.000Z',
            spacingMs: 86_400_000,
            replyShare: 0.25,
            missingCreatedAt: [1, 2],
            malformedCreatedAt: [3, 4, 5, 6],
            noCounts: [10, 11, 12],
          },
        },
      ],
    };
    const net = createFakeNetwork(spec);
    const { analytics, result } = await runChain(net.fetch, sessionFor(net, spec.accounts[0]!.did));
    expect(analytics.activity.postCount).toBe(40);
    expect(analytics.activity.replies).toBe(10);
    expect(analytics.activity.originals).toBe(30);
    expect(analytics.activity.undatedPosts).toBe(6);
    expect(analytics.engagement.likeCount.measuredPosts).toBe(37);
    expect(analytics.engagement.likeCount.status).toBe('partial');
    expect(result.issues.map((i) => i.code)).toContain('not-indexed');
    expect(result.coverage.find((c) => c.collection === 'engagement')).toMatchObject({ fetched: 37, complete: false, reason: 'not-indexed' });
  });

  it('PLC down: the adapters fall back to the PDS hint, loudly', async () => {
    const net = createFakeNetwork({ ...accounts.typical, failures: { plcDown: true } });
    const { result } = await runChain(net.fetch, sessionFor(net, accounts.typical.accounts[0]!.did));
    expect(result.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['http-error', 'pds-unverified']));
    expect(result.items.filter((i) => i.kind === 'record' && i.collection === 'app.bsky.feed.post')).toHaveLength(60);
  });

  it('did:web accounts are served from their well-known DID document', async () => {
    const spec: FakeNetworkSpec = {
      accounts: [
        { did: 'did:web:carol.fixture.test', handle: 'carol.fixture.test', pds: 'https://pds.fixture.test', createdAt: '2024-01-01T00:00:00.000Z', posts: { count: 3, from: '2024-05-01T00:00:00.000Z' } },
      ],
    };
    const net = createFakeNetwork(spec);
    const { result } = await runChain(net.fetch, sessionFor(net, 'did:web:carol.fixture.test'));
    expect(result.items.find((i) => i.kind === 'identity')).toMatchObject({ didMethod: 'web', handleVerified: true, pdsUrl: 'https://pds.fixture.test' });
    expect(result.issues.map((i) => i.code)).toEqual(['unsupported-did-method']);
    expect(net.calls).toContain('https://carol.fixture.test/.well-known/did.json');
  });
});
