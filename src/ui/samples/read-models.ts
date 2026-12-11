/**
 * Demo data as ReadModels (spec §3 US-10, task T3). Synthetic only: `did:plc:fixture…` DIDs,
 * `*.fixture.test` handles and hosts, `origin: 'demo'`. Facts only: no user-facing sentences
 * (except `Problem.detail`, which stands for a supplier's own message). Deterministic: no clock,
 * no randomness.
 *
 *   complete      every collection read to the end, every counter known
 *   partial       the hard cases: capped reads, a failed read, unknown counters, undated posts,
 *                 hostile text and a non-https origin (presenters must not link it, US-11.2)
 *   empty         confirmed zeros everywhere (never unknown)
 *   two-accounts  two signed-in accounts read at different times; the second one's analysis failed
 *
 * The old `UiInputs` samples are archived in transition/ui/archive/v1-dashboard-model/ (T17).
 */
import type { CollectionFacts, Count, EngagementFacts, PostingFacts, ReadModel } from '../ports/read-model';

export type SampleReadId = 'complete' | 'partial' | 'empty' | 'two-accounts' | 'investigation';

export interface SampleReads {
  id: SampleReadId;
  /** One per signed-in account. */
  reads: ReadModel[];
}

const PDS = 'https://pds.fixture.test';
const DAY_MS = 86_400_000;

const complete = (value: number): Count => ({ value, status: 'complete', reason: null });
const capped = (value: number): Count => ({ value, status: 'partial', reason: 'record-cap' });

function bsky(nsid: string, count: Count): CollectionFacts {
  return { nsid, appId: 'app.bsky', appName: 'Bluesky', analysed: true, count };
}

/**
 * Posts per UTC day for `count` days ending at `end`, cycling `pattern` (zeros are omitted, as in
 * the analytics output). When `total` is given, the most recent day absorbs the difference so the
 * days sum to exactly `total`.
 */
function days(end: string, count: number, pattern: number[], total?: number): { date: string; posts: number }[] {
  const endMs = Date.parse(`${end}T00:00:00.000Z`);
  const out: { date: string; posts: number }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const posts = pattern[(count - 1 - i) % pattern.length] ?? 0;
    if (posts > 0) out.push({ date: new Date(endMs - i * DAY_MS).toISOString().slice(0, 10), posts });
  }
  if (total !== undefined) {
    const last = out[out.length - 1]!;
    last.posts += total - sum(out);
    if (last.posts <= 0) throw new Error('days(): pattern too large for total');
  }
  return out;
}

const sum = (rows: { posts: number }[]): number => rows.reduce((n, r) => n + r.posts, 0);

function engagementOf(postsRead: number | null, metrics: EngagementFacts['metrics']): EngagementFacts {
  return { postsRead, metrics };
}

// ---------------------------------------------------------------------------
// complete
// ---------------------------------------------------------------------------

const C_DAYS = days('2026-11-10', 30, [2, 2, 3, 2, 2, 1, 2]);
const C_POSTS = sum(C_DAYS);
const C_REPLIES = Math.floor(C_POSTS / 4);

const completeRead: ReadModel = {
  did: 'did:plc:fixturecomplete00000000001',
  origin: 'demo',
  readAt: '2026-11-10T20:30:00.000Z',
  subject: {
    handle: 'complete.fixture.test',
    handleCheck: 'confirmed',
    pdsOrigin: PDS,
    createdAt: '2024-02-01T09:00:00.000Z',
    pastHandles: [
      { handle: 'old-complete.fixture.test', firstSeenAt: '2024-02-01T09:00:00.000Z' },
      { handle: 'complete.fixture.test', firstSeenAt: '2025-03-15T12:00:00.000Z' },
    ],
  },
  collectionTotal: complete(8),
  collections: [
    bsky('app.bsky.feed.post', complete(C_POSTS)),
    bsky('app.bsky.feed.like', complete(840)),
    bsky('app.bsky.feed.repost', complete(64)),
    bsky('app.bsky.graph.follow', complete(212)),
    bsky('app.bsky.graph.block', complete(0)),
    bsky('app.bsky.graph.list', complete(1)),
    bsky('app.bsky.actor.profile', complete(1)),
    { nsid: 'com.whtwnd.blog.entry', appId: 'com.whtwnd', appName: 'WhiteWind', analysed: false, count: complete(3) },
  ],
  posting: {
    posts: complete(C_POSTS),
    originals: C_POSTS - C_REPLIES,
    replies: C_REPLIES,
    unknownReplyStatus: 0,
    undated: 0,
    byUtcDay: C_DAYS,
  },
  engagement: engagementOf(C_POSTS, {
    likes: { total: complete(312), measuredPosts: C_POSTS },
    reposts: { total: complete(58), measuredPosts: C_POSTS },
    replies: { total: complete(77), measuredPosts: C_POSTS },
    quotes: { total: complete(16), measuredPosts: C_POSTS },
  }),
  observations: null,
  problems: [],
  contacted: [], // demo data contacts no server, like the translator's output for a fixtures read
};

// ---------------------------------------------------------------------------
// partial
// ---------------------------------------------------------------------------

const P_CAP = 1000;
const P_UNDATED = 3;
const P_DAYS = days('2026-11-10', 90, [16, 0, 18, 14, 0, 12, 17], P_CAP - P_UNDATED);
const P_REPLIES = 300;
const P_UNKNOWN_REPLY = 12;
const P_MEASURED = 880;
const notIndexed = (value: number | null): Count =>
  value === null ? { value: null, status: 'unknown', reason: 'not-indexed' } : { value, status: 'partial', reason: 'not-indexed' };

const partialPosting: PostingFacts = {
  posts: capped(P_CAP),
  originals: P_CAP - P_REPLIES - P_UNKNOWN_REPLY,
  replies: P_REPLIES,
  unknownReplyStatus: P_UNKNOWN_REPLY,
  undated: P_UNDATED,
  byUtcDay: P_DAYS,
};

const partialRead: ReadModel = {
  did: 'did:plc:fixturepartial000000000001',
  origin: 'demo',
  readAt: '2026-11-10T20:30:00.000Z',
  subject: {
    handle: 'partial.fixture.test',
    handleCheck: 'not-checked',
    // Deliberately unsafe: presenters may link only https origins (US-11.2).
    pdsOrigin: 'javascript:alert(1)',
    createdAt: null,
    pastHandles: null,
  },
  collectionTotal: complete(8),
  collections: [
    bsky('app.bsky.feed.post', capped(P_CAP)),
    bsky('app.bsky.feed.like', capped(P_CAP)),
    bsky('app.bsky.feed.repost', { value: null, status: 'unknown', reason: 'read-error' }),
    bsky('app.bsky.graph.follow', complete(431)),
    bsky('app.bsky.graph.block', complete(7)),
    bsky('app.bsky.graph.list', complete(2)),
    bsky('app.bsky.actor.profile', complete(1)),
    // An app the registry does not know yet: no display name, analysed unknown.
    { nsid: 'fyi.unravel.frontpage.post', appId: 'fyi.unravel', appName: null, analysed: null, count: complete(4) },
  ],
  posting: partialPosting,
  engagement: engagementOf(P_CAP, {
    likes: { total: notIndexed(2_140), measuredPosts: P_MEASURED },
    reposts: { total: notIndexed(301), measuredPosts: P_MEASURED },
    replies: { total: notIndexed(0), measuredPosts: P_MEASURED },
    quotes: { total: notIndexed(null), measuredPosts: 0 },
  }),
  observations: null,
  problems: [
    {
      severity: 'error',
      code: 'http-error',
      where: 'app.bsky.feed.repost',
      // Hostile text: must render as text, never as markup (US-11.2).
      detail: 'Reading reposts failed (HTTP 502). <img src=x onerror=alert(1)> Try again later.',
      retryable: true,
    },
    {
      severity: 'warning',
      code: 'not-indexed',
      where: 'engagement',
      detail: 'The public index did not report counts for 120 posts.',
      retryable: true,
    },
  ],
  contacted: [], // demo data contacts no server, like the translator's output for a fixtures read
};

// ---------------------------------------------------------------------------
// empty
// ---------------------------------------------------------------------------

const zeroMetric = { total: complete(0), measuredPosts: 0 };

const emptyRead: ReadModel = {
  did: 'did:plc:fixtureempty00000000000001',
  origin: 'demo',
  readAt: '2026-11-10T20:30:00.000Z',
  subject: {
    handle: 'empty.fixture.test',
    handleCheck: 'confirmed',
    pdsOrigin: PDS,
    createdAt: '2026-11-01T08:00:00.000Z',
    pastHandles: [{ handle: 'empty.fixture.test', firstSeenAt: '2026-11-01T08:00:00.000Z' }],
  },
  collectionTotal: complete(5),
  collections: [
    bsky('app.bsky.feed.post', complete(0)),
    bsky('app.bsky.feed.like', complete(0)),
    bsky('app.bsky.feed.repost', complete(0)),
    bsky('app.bsky.graph.follow', complete(0)),
    bsky('app.bsky.graph.block', complete(0)),
  ],
  posting: { posts: complete(0), originals: 0, replies: 0, unknownReplyStatus: 0, undated: 0, byUtcDay: [] },
  engagement: engagementOf(0, { likes: zeroMetric, reposts: zeroMetric, replies: zeroMetric, quotes: zeroMetric }),
  observations: null,
  problems: [],
  contacted: [], // demo data contacts no server, like the translator's output for a fixtures read
};

// ---------------------------------------------------------------------------
// two-accounts
// ---------------------------------------------------------------------------

const A_DAYS = days('2026-11-10', 14, [1, 0, 2, 1, 0, 0, 3]);
const A_POSTS = sum(A_DAYS);

const personalRead: ReadModel = {
  did: 'did:plc:fixturetwoaccounts0000000a',
  origin: 'demo',
  readAt: '2026-11-10T20:30:00.000Z',
  subject: {
    handle: 'alex.fixture.test',
    handleCheck: 'confirmed',
    pdsOrigin: PDS,
    createdAt: '2025-01-05T10:00:00.000Z',
    pastHandles: [{ handle: 'alex.fixture.test', firstSeenAt: '2025-01-05T10:00:00.000Z' }],
  },
  collectionTotal: complete(4),
  collections: [
    bsky('app.bsky.feed.post', complete(A_POSTS)),
    bsky('app.bsky.feed.like', complete(95)),
    bsky('app.bsky.graph.follow', complete(60)),
    bsky('app.bsky.graph.block', complete(3)),
  ],
  posting: { posts: complete(A_POSTS), originals: A_POSTS - 2, replies: 2, unknownReplyStatus: 0, undated: 0, byUtcDay: A_DAYS },
  engagement: engagementOf(A_POSTS, {
    likes: { total: complete(40), measuredPosts: A_POSTS },
    reposts: { total: complete(4), measuredPosts: A_POSTS },
    replies: { total: complete(6), measuredPosts: A_POSTS },
    quotes: { total: complete(1), measuredPosts: A_POSTS },
  }),
  observations: null,
  problems: [],
  contacted: [], // demo data contacts no server, like the translator's output for a fixtures read
};

const workRead: ReadModel = {
  did: 'did:plc:fixturetwoaccounts0000000b',
  origin: 'demo',
  readAt: '2026-11-10T20:34:10.000Z',
  subject: {
    handle: 'alex-work.fixture.test',
    handleCheck: 'not-confirmed',
    pdsOrigin: 'https://pds-two.fixture.test',
    createdAt: '2025-06-20T15:30:00.000Z',
    pastHandles: [{ handle: 'alex-work.fixture.test', firstSeenAt: '2025-06-20T15:30:00.000Z' }],
  },
  collectionTotal: complete(4),
  collections: [
    bsky('app.bsky.feed.post', complete(12)),
    bsky('app.bsky.feed.like', complete(30)),
    bsky('app.bsky.graph.follow', complete(25)),
    bsky('app.bsky.graph.block', complete(0)),
  ],
  // Records were read, but the calculation failed (US-5.3).
  posting: null,
  engagement: null,
  observations: null,
  problems: [
    { severity: 'error', code: 'analysis-failed', where: null, detail: 'The calculation did not finish.', retryable: true },
  ],
  contacted: [],
};

// A long-running community account with a recent burst and uneven read coverage.
const investigationDays = days('2026-12-09', 180, [2, 5, 0, 4, 7, 3, 1])
  .map(day => day.date === '2026-11-27' ? { ...day, posts: 48 } : day);
const investigationPosts = sum(investigationDays) + 8;
const investigationCollections: CollectionFacts[] = [
  bsky('app.bsky.feed.post', capped(investigationPosts)),
  bsky('app.bsky.feed.like', capped(1_000)),
  bsky('app.bsky.feed.repost', complete(178)),
  bsky('app.bsky.graph.follow', complete(734)),
  bsky('app.bsky.graph.block', complete(24)),
  bsky('app.bsky.graph.list', complete(7)),
  bsky('app.bsky.graph.listitem', complete(143)),
  bsky('app.bsky.actor.profile', complete(1)),
  { nsid: 'com.whtwnd.blog.entry', appId: 'com.whtwnd', appName: 'WhiteWind', analysed: false,
    count: { value: null, status: 'not-available', reason: 'not-read' } },
  { nsid: 'pub.leaflet.document', appId: 'pub.leaflet', appName: 'Leaflet', analysed: false,
    count: { value: null, status: 'not-available', reason: 'not-read' } },
];

const investigationRead: ReadModel = {
  did: 'did:plc:fixtureharborsignal00001',
  origin: 'demo',
  readAt: '2026-12-10T16:45:00.000Z',
  subject: {
    handle: 'harbor-signal.fixture.test',
    handleCheck: 'confirmed',
    pdsOrigin: PDS,
    createdAt: '2023-08-18T14:00:00.000Z',
    pastHandles: [
      { handle: 'tideline-notes.fixture.test', firstSeenAt: '2023-08-18T14:00:00.000Z' },
      { handle: 'harbor-dispatch.fixture.test', firstSeenAt: '2024-06-03T09:30:00.000Z' },
      { handle: 'harbor-signal.fixture.test', firstSeenAt: '2026-11-25T17:00:00.000Z' },
    ],
  },
  collectionTotal: complete(investigationCollections.length),
  collections: investigationCollections,
  posting: {
    posts: capped(investigationPosts),
    originals: investigationPosts - 336,
    replies: 318,
    unknownReplyStatus: 18,
    undated: 8,
    byUtcDay: investigationDays,
  },
  engagement: engagementOf(investigationPosts, {
    likes: { total: notIndexed(18_920), measuredPosts: investigationPosts - 42 },
    reposts: { total: notIndexed(3_714), measuredPosts: investigationPosts - 85 },
    replies: { total: notIndexed(2_197), measuredPosts: investigationPosts - 120 },
    quotes: { total: notIndexed(482), measuredPosts: investigationPosts - 260 },
  }),
  observations: null,
  problems: [
    { severity: 'warning', code: 'record-cap', where: 'app.bsky.feed.post', detail: '', retryable: false },
    { severity: 'warning', code: 'not-indexed', where: 'engagement', detail: '', retryable: true },
  ],
  contacted: [],
};

export const SAMPLE_READS: readonly SampleReads[] = [
  { id: 'complete', reads: [completeRead] },
  { id: 'partial', reads: [partialRead] },
  { id: 'empty', reads: [emptyRead] },
  { id: 'two-accounts', reads: [personalRead, workRead] },
  { id: 'investigation', reads: [investigationRead] },
];
