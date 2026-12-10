// Regression: when a read hits the record cap, the NEWEST records are kept.
//
// A real PDS returns the newest records first by default; `reverse=true` returns the oldest first
// (checked against the live server with the public @bsky.app account on 2026-12-09/10). The
// adapter used to send reverse=true for "newest first", so an account over the cap kept its oldest
// 1,000 posts and its recent activity never reached the Activity chart. Both fake networks had the
// same wrong assumption, which is why no offline test saw it.
import { describe, expect, it } from 'vitest';
import { collect } from '../../src/adapters';
import type { RecordItem } from '../../src/adapters/contract';
import { analyze } from '../../src/analytics';
import { normalize } from '../../src/normalize';
import { createPipeline } from '../../src/pipeline';
import { loadAccounts } from '../../src/registry';
import { createLoaderPort, presentActivity, presentOverview } from '../../src/ui';
import { fixtureDid } from '../support/accounts';
import { APPVIEW_ORIGIN, PLC_ORIGIN, createFakeNetwork, fakeTid, sessionFor, type FakeNetworkSpec, type FakePost } from '../support/fake-network';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const DAY = 86_400_000;
const FIRST = Date.parse('2022-09-19T12:00:00.000Z'); // post 0; post 1,199 falls on 2025-12-31
const TOTAL = 1_200;
const CAP = 1_000;
const POSTS = 'app.bsky.feed.post';

/** One post a day, with known record keys in repo order (oldest first). */
const posts: FakePost[] = Array.from({ length: TOTAL }, (_, i) => ({
  rkey: fakeTid(100_000 + i),
  createdAt: new Date(FIRST + i * DAY).toISOString(),
  text: `post ${i}`,
}));
const keyOf = (i: number) => posts[i]!.rkey!;
const dayOf = (i: number) => new Date(FIRST + i * DAY).toISOString().slice(0, 10);

const DID = fixtureDid('order');
const PDS = 'https://pds.fixture.test';
const spec: FakeNetworkSpec = {
  accounts: [{ did: DID, handle: 'order.fixture.test', pds: PDS, createdAt: '2022-09-01T00:00:00.000Z', posts }],
};

const context = (network: ReturnType<typeof createFakeNetwork>) => ({ fetch: network.fetch, sleep: async () => {}, now: () => NOW });

describe('a read that hits the record cap keeps the newest records', () => {
  it('sanity: the dates used below are what the comments say', () => {
    expect(dayOf(0)).toBe('2022-09-19');
    expect(dayOf(TOTAL - 1)).toBe('2025-12-31');
  });

  it('the fake network orders records like a real PDS: newest first by default, oldest first with reverse=true', async () => {
    const network = createFakeNetwork(spec);
    const list = async (extra: string) => {
      const res = await network.fetch(`${PDS}/xrpc/com.atproto.repo.listRecords?repo=${DID}&collection=${POSTS}&limit=2${extra}`);
      return ((await res.json()) as { records: { uri: string }[] }).records.map((r) => r.uri.split('/').pop());
    };
    expect(await list('')).toEqual([keyOf(TOTAL - 1), keyOf(TOTAL - 2)]);
    expect(await list('&reverse=true')).toEqual([keyOf(0), keyOf(1)]);
  });

  it('keeps the newest 1,000 of 1,200 posts across ten pages, drops the oldest 200, and reports partial coverage', async () => {
    const network = createFakeNetwork(spec);
    const result = await collect({ subject: { did: DID, pdsUrl: PDS }, collections: [POSTS] }, { context: context(network) });

    const kept = result.items.filter((i): i is RecordItem => i.kind === 'record' && i.collection === POSTS).map((i) => i.rkey);
    expect(kept).toHaveLength(CAP);
    expect(new Set(kept).size).toBe(CAP);

    const newest = new Set(Array.from({ length: CAP }, (_, n) => keyOf(TOTAL - CAP + n)));
    expect(kept.filter((k) => !newest.has(k))).toEqual([]); // nothing outside the newest 1,000
    expect(kept).toContain(keyOf(TOTAL - 1)); // the very latest post
    expect(kept).toContain(keyOf(TOTAL - CAP)); // the oldest one that still fits
    for (let i = 0; i < TOTAL - CAP; i++) expect(kept).not.toContain(keyOf(i)); // the 200 oldest are beyond the cap

    expect(result.coverage.find((c) => c.collection === POSTS)).toEqual({ source: 'atproto', collection: POSTS, fetched: CAP, complete: false, reason: 'record-cap' });

    // Ten pages of 100, none asking the server to reverse its newest-first default.
    const pages = network.calls.filter((u) => u.includes('com.atproto.repo.listRecords')).map((u) => new URL(u).searchParams);
    expect(pages).toHaveLength(10);
    expect(pages.every((q) => q.get('reverse') === null && q.get('limit') === '100')).toBe(true);
  });

  it("order: 'oldest-first' still keeps the oldest records, for a caller that wants them", async () => {
    const network = createFakeNetwork(spec);
    const result = await collect(
      { subject: { did: DID, pdsUrl: PDS }, collections: [POSTS], options: { order: 'oldest-first', maxRecordsPerCollection: 300 } },
      { context: context(network) },
    );
    const kept = result.items.filter((i): i is RecordItem => i.kind === 'record').map((i) => i.rkey);
    expect(kept).toHaveLength(300);
    expect(kept).toContain(keyOf(0));
    expect(kept).not.toContain(keyOf(300));
  });

  it('the Activity chart shows the most recent posts, and says the count is a minimum', async () => {
    const network = createFakeNetwork(spec);
    const session = sessionFor(network, DID);
    const pipeline = createPipeline({
      loadAccounts,
      collect: (request, opts) => collect(request, { ...opts, context: { ...opts?.context, sleep: async () => {} } }),
      normalize,
      analyze,
      endpoints: { plcDirectory: PLC_ORIGIN, appView: APPVIEW_ORIGIN },
      fetch: network.fetch,
      now: () => NOW,
    });
    const outcome = await createLoaderPort({ pipeline, getSession: () => session }).load(DID, new AbortController().signal, () => {});
    if (outcome.kind !== 'done') throw new Error(`expected a finished read, got ${outcome.kind}`);

    // What analytics counted: the newest day is there, the dropped days are not.
    const days = outcome.model.posting!.byUtcDay.map((d) => d.date);
    expect(days).toContain(dayOf(TOTAL - 1));
    expect(days).toContain(dayOf(TOTAL - CAP));
    expect(days).not.toContain(dayOf(0));
    expect(days).not.toContain(dayOf(TOTAL - CAP - 1));

    // What the user sees.
    expect(presentOverview([outcome.model]).accounts[0]!.posting.headline).toBe('At least 1,000 posts and replies');
    const timeline = presentActivity([outcome.model]).accounts[0]!.timeline;
    const latest = timeline.points.find((p) => p.date === dayOf(TOTAL - 1));
    expect(latest?.value).toBe(1); // yesterday's post is on the chart
    expect(timeline.points.filter((p) => (p.value ?? 0) > 0).length).toBeGreaterThan(300); // a year of daily posts, not an empty chart
  });
});
