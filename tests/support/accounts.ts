/**
 * Ready-made fake-network specs. Everything is obviously fake: DIDs start with
 * `did:plc:fixture` (or are did:web on a `.fixture.test` host), handles and
 * hosts end in `.fixture.test`. No real person is modelled.
 */

import type { FakeAccountSpec, FakeCounts, FakeNetworkSpec, FakePost, FakeRecord } from './fake-network';

const DAY = 86_400_000;

/** `did:plc:fixture<tag>` padded with 'a' to the 24 base32 chars a did:plc needs. */
export function fixtureDid(tag: string): string {
  const body = `fixture${tag}`.padEnd(24, 'a');
  if (!/^[a-z2-7]{24}$/.test(body)) throw new Error(`fixtureDid: bad tag ${tag}`);
  return `did:plc:${body}`;
}

// ---------------------------------------------------------------------------
// typical: the same account as the adapters' `typical` fixture
// (src/adapters/fixtures/data.ts), rebuilt here record for record so the
// parity test can demand identical output. Keep in step with that file.
// ---------------------------------------------------------------------------

const ALICE_DID = 'did:plc:fixtureaaaaaaaaaaaaaaaaa';
const ALICE_PDS = 'https://pds.fixture.test';

/** Same seeded PRNG (mulberry32, seed 210) and call order as the fixture. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const TID = '234567abcdefghijklmnopqrstuvwxyz';
function fxRkey(n: number): string {
  let s = '';
  let v = n + 1000;
  for (let i = 0; i < 13; i++) {
    s = TID[v % 32]! + s;
    v = Math.floor(v / 32);
  }
  return s;
}
const fxCid = (kind: string, n: number) => `bafyfixture${kind}${String(n).padStart(6, '0')}`;
const otherDid = (n: number) => `did:plc:fixture${'b'.repeat(16)}${(n % 6) + 2}`;

function aliceAccount(withData: boolean): FakeAccountSpec {
  const base = Date.parse('2025-09-01T00:00:00.000Z');
  const rand = mulberry32(210);
  const posts: FakePost[] = [];
  const records: Record<string, FakeRecord[]> = {};
  if (withData) {
    records['app.bsky.actor.profile'] = [
      {
        rkey: 'self',
        cid: fxCid('prof', 0),
        value: { $type: 'app.bsky.actor.profile', displayName: 'Alice Fixture', description: 'Synthetic test account.' },
      },
    ];
    for (let i = 0; i < 60; i++) {
      const createdAt = new Date(base + i * 2 * DAY + Math.floor(rand() * 20) * 3_600_000).toISOString();
      const counts: FakeCounts = {
        likeCount: Math.floor(rand() * 40),
        repostCount: Math.floor(rand() * 8),
        replyCount: Math.floor(rand() * 6),
        quoteCount: Math.floor(rand() * 3),
      };
      posts.push({
        rkey: fxRkey(i),
        cid: fxCid('post', i),
        createdAt,
        text: `Fixture post ${i} ${i % 4 === 0 ? '#fixture' : ''}`.trim(),
        reply: i % 7 === 3,
        counts,
      });
    }
    const subjectPost = (i: number) => ({ uri: `at://${otherDid(i)}/app.bsky.feed.post/${fxRkey(i)}`, cid: fxCid('xpost', i) });
    records['app.bsky.feed.like'] = Array.from({ length: 40 }, (_, i) => ({
      rkey: fxRkey(100 + i),
      cid: fxCid('like', i),
      value: { $type: 'app.bsky.feed.like', subject: subjectPost(i), createdAt: new Date(base + i * 3 * DAY).toISOString() },
    }));
    records['app.bsky.feed.repost'] = Array.from({ length: 8 }, (_, i) => ({
      rkey: fxRkey(200 + i),
      cid: fxCid('rep', i),
      value: { $type: 'app.bsky.feed.repost', subject: subjectPost(i), createdAt: new Date(base + i * 9 * DAY).toISOString() },
    }));
    records['app.bsky.graph.follow'] = Array.from({ length: 25 }, (_, i) => ({
      rkey: fxRkey(300 + i),
      cid: fxCid('fol', i),
      value: { $type: 'app.bsky.graph.follow', subject: otherDid(i), createdAt: new Date(base + i * DAY).toISOString() },
    }));
    records['app.bsky.graph.block'] = Array.from({ length: 2 }, (_, i) => ({
      rkey: fxRkey(400 + i),
      cid: fxCid('blk', i),
      value: { $type: 'app.bsky.graph.block', subject: otherDid(50 + i), createdAt: new Date(base + i * 20 * DAY).toISOString() },
    }));
    records['site.standard.document'] = [
      {
        rkey: fxRkey(500),
        cid: fxCid('doc', 0),
        value: { $type: 'site.standard.document', title: 'Fixture article', publishedAt: new Date(base + 30 * DAY).toISOString() },
      },
    ];
  }
  return {
    did: ALICE_DID,
    handle: 'alice.fixture.test',
    pds: ALICE_PDS,
    createdAt: '2025-03-01T12:00:00.000Z',
    pastHandles: [{ handle: 'alice-old.fixture.test', until: '2025-09-15T08:30:00.000Z' }],
    // The profile record is in `collections` (with the fixture's cid), not generated.
    profile: { displayName: 'Alice Fixture', followersCount: withData ? 123 : 0, record: false },
    posts,
    collections: records,
  };
}

/** ~60 posts plus likes, reposts, follows, blocks and a Standard.site document. Same as fixture 'typical'. */
export const typical: FakeNetworkSpec = { accounts: [aliceAccount(true)] };

/** Valid account, every collection empty. Same as fixture 'empty'. */
export const empty: FakeNetworkSpec = { accounts: [aliceAccount(false)] };

/** PDS fine, AppView 503 (no engagement counts). Same as fixture 'appview-down'. */
export const countsDown: FakeNetworkSpec = { ...typical, failures: { appViewDown: true } };

/** AppView 429 with a one-hour Retry-After. Same as fixture 'rate-limited'. */
export const rateLimited: FakeNetworkSpec = { ...typical, failures: { appViewRateLimited: { retryAfterSeconds: 3600 } } };

/** The PDS answers 503 to everything. Same as fixture 'pds-down'. */
export const serverDown: FakeNetworkSpec = { ...typical, failures: { pdsDown: [ALICE_PDS] } };

// ---------------------------------------------------------------------------
// Beyond the fixtures
// ---------------------------------------------------------------------------

/**
 * 1,200 posts in the repo, so the adapters' default cap reads exactly 1,000
 * and marks the post collection `record-cap`. (With exactly 1,000 posts the
 * fake, like the fixture, sends no cursor after the last page and the read
 * would count as complete.) Plus 1,500 likes (also capped) and other collections.
 */
export const large: FakeNetworkSpec = {
  accounts: [
    {
      did: fixtureDid('large'),
      handle: 'large.fixture.test',
      pds: 'https://pds.fixture.test',
      createdAt: '2022-06-01T00:00:00.000Z',
      profile: { displayName: 'Large Fixture', followersCount: 4_200 },
      posts: { count: 1_200, from: '2023-01-01T08:00:00.000Z', spacingMs: 12 * 3_600_000, replyShare: 0.2 },
      collections: {
        'app.bsky.feed.like': 1_500,
        'app.bsky.feed.repost': 200,
        'app.bsky.graph.follow': 300,
        'site.standard.document': 5,
      },
    },
  ],
};

/** Posts with millions of likes (one above 2^31) to catch overflow and formatting bugs. */
export const hugeCounts: FakeNetworkSpec = {
  accounts: [
    {
      did: fixtureDid('huge'),
      handle: 'huge.fixture.test',
      pds: 'https://pds.fixture.test',
      createdAt: '2023-01-01T00:00:00.000Z',
      profile: { displayName: 'Huge Fixture', followersCount: 98_765_432 },
      posts: {
        count: 30,
        from: '2025-01-01T12:00:00.000Z',
        spacingMs: DAY,
        counts: (i) =>
          i === 29
            ? { likeCount: 2_147_483_648, repostCount: 51_000_000, replyCount: 3_000_000, quoteCount: 1_200_000 }
            : { likeCount: (i + 1) * 1_000_003, repostCount: 250_000 * i, replyCount: 40_000 + i, quoteCount: 9_000 * i },
      },
    },
  ],
};

const KNOWN_OTHER_APPS: Record<string, number> = {
  'chat.bsky.actor.declaration': 1,
  'site.standard.document': 4,
  'site.standard.publication': 1,
  'pub.leaflet.document': 6,
  'pub.leaflet.publication': 2,
  'sh.tangled.repo': 3,
  'sh.tangled.graph.follow': 5,
  'blue.linkat.board': 1,
};
function manyAppCollections(): Record<string, number> {
  const out: Record<string, number> = { 'app.bsky.feed.like': 12, 'app.bsky.graph.follow': 7, ...KNOWN_OTHER_APPS };
  // 14 made-up apps: six with 4 collections, eight with 3 (48 collections).
  for (let k = 0; k < 14; k++) {
    const app = `test.fixtureapp${String.fromCharCode(97 + k)}`;
    const n = k < 6 ? 4 : 3;
    for (let c = 0; c < n; c++) out[`${app}.record.kind${String.fromCharCode(97 + c)}`] = (k % 5) + 1;
  }
  return out;
}

/**
 * 20 apps and 60 collections, mostly not Bluesky: 4 Bluesky collections
 * (profile, post, like, follow), 8 from apps the registry knows but does not
 * support, and 48 from 14 apps it has never heard of.
 */
export const manyApps: FakeNetworkSpec = {
  accounts: [
    {
      did: fixtureDid('manyapps'),
      handle: 'manyapps.fixture.test',
      pds: 'https://pds.fixture.test',
      createdAt: '2024-02-01T00:00:00.000Z',
      profile: { displayName: 'Many Apps Fixture', description: 'Uses everything.' },
      posts: { count: 20, from: '2025-05-01T10:00:00.000Z' },
      collections: manyAppCollections(),
    },
  ],
};

/** 600 posts spread evenly over ten years (2016 to 2025). */
export const longHistory: FakeNetworkSpec = {
  accounts: [
    {
      did: fixtureDid('longhistory'),
      handle: 'longhistory.fixture.test',
      pds: 'https://pds.fixture.test',
      createdAt: '2015-11-01T00:00:00.000Z',
      pastHandles: [
        { handle: 'early.fixture.test', until: '2018-03-01T00:00:00.000Z' },
        { handle: 'middle.fixture.test', until: '2022-07-01T00:00:00.000Z' },
      ],
      profile: { displayName: 'Long History Fixture' },
      posts: { count: 600, from: '2016-01-01T09:00:00.000Z', to: '2025-12-31T21:00:00.000Z', replyShare: 0.3 },
    },
  ],
};

// A handle near the real limits: three labels (two at the 63-char label
// maximum) plus `.fixture.test`, 191 chars in all (handles may be 253).
const LONG_LABEL = 'long'.repeat(15) + 'xyz'; // 63
const LONG_HANDLE = `${LONG_LABEL}.${LONG_LABEL.replace(/x/g, 'q')}.${'name'.repeat(12)}ab.fixture.test`;
// Bluesky caps display names at 64 graphemes.
const LONG_NAME = 'Fixture Person With An Exceptionally Long Display Name Ending Ok'.slice(0, 64);

/** A very long handle, display name, description and post text, all within what the real code accepts. */
export const longText: FakeNetworkSpec = {
  accounts: [
    {
      did: fixtureDid('longtext'),
      handle: LONG_HANDLE,
      pds: 'https://pds.fixture.test',
      createdAt: '2024-03-01T00:00:00.000Z',
      profile: { displayName: LONG_NAME, description: 'Description. '.repeat(19).trim() },
      posts: { count: 10, from: '2025-04-01T00:00:00.000Z', text: (i) => `Long post ${i} `.padEnd(300, 'x') },
    },
  ],
};

/** Two identities on two different PDS hosts, in one network. */
export const twoAccounts: FakeNetworkSpec = {
  accounts: [
    {
      did: fixtureDid('twobob'),
      handle: 'bob.fixture.test',
      pds: 'https://pds.fixture.test',
      createdAt: '2024-01-15T00:00:00.000Z',
      profile: { displayName: 'Bob Fixture', followersCount: 12 },
      posts: { count: 25, from: '2025-06-01T07:00:00.000Z', replyShare: 0.2 },
      collections: { 'app.bsky.feed.like': 9 },
    },
    {
      did: fixtureDid('twocarol'),
      handle: 'carol.fixture.test',
      pds: 'https://pds2.fixture.test',
      createdAt: '2024-04-20T00:00:00.000Z',
      pastHandles: [{ handle: 'carol-old.fixture.test', until: '2024-09-01T00:00:00.000Z' }],
      profile: { displayName: 'Carol Fixture', followersCount: 340 },
      posts: { count: 40, from: '2025-02-01T18:00:00.000Z', spacingMs: 3 * DAY },
      collections: { 'app.bsky.graph.follow': 14, 'pub.leaflet.document': 2 },
    },
  ],
};

/** Every named spec, for tests that sweep them all. */
export const ALL_SPECS: Readonly<Record<string, FakeNetworkSpec>> = {
  typical,
  empty,
  countsDown,
  rateLimited,
  serverDown,
  large,
  hugeCounts,
  manyApps,
  longHistory,
  longText,
  twoAccounts,
};
