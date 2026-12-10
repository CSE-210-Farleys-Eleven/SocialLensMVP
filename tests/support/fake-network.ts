/**
 * A parameterised fake network for whole-app tests.
 *
 * `createFakeNetwork(spec).fetch` answers like the three real servers the app
 * talks to, for the fake accounts in `spec`:
 *   - the PLC directory (https://plc.directory): DID documents, audit logs
 *   - each account's PDS: describeRepo, listRecords (and did:web documents)
 *   - the Bluesky public AppView (https://public.api.bsky.app): resolveHandle,
 *     getProfile, getPosts, getAuthorFeed
 *
 * It is written independently of `src/adapters/fixtures` (no runtime import)
 * so it cannot silently inherit that fixture's behaviour; the integration
 * test checks parity against it instead.
 *
 * Rules: deterministic (no Math.random, no clock reads: same spec, same
 * bytes), and portable (no Node-only APIs) so it can be bundled for a browser.
 * A spec mistake (unknown DID in sessionFor, duplicate account) throws: that
 * is a bug in the test, not a network condition.
 */

import type { AuthSession, SessionInfo } from '../../src/auth/contract';

export const PLC_ORIGIN = 'https://plc.directory';
export const APPVIEW_ORIGIN = 'https://public.api.bsky.app';

const POST = 'app.bsky.feed.post';
const PROFILE = 'app.bsky.actor.profile';
const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------
// Spec
// ---------------------------------------------------------------------------

/** What the AppView reports for one post. An absent field is omitted from the view (the AppView does this for zeros). */
export interface FakeCounts {
  likeCount?: number;
  repostCount?: number;
  replyCount?: number;
  quoteCount?: number;
}

/** One post, fully explicit. */
export interface FakePost {
  rkey?: string;
  cid?: string;
  /**
   * Written into the record as-is. `undefined` (or absent) = the record has no
   * createdAt. Any non-ISO value (number, 'not a date', no time zone) models a
   * malformed one.
   */
  createdAt?: unknown;
  text?: string;
  langs?: string[];
  /** Reply to the previous post in the list. */
  reply?: boolean;
  /** AppView counts. `null` = the AppView has no view of this post (not indexed). Default: a deterministic formula. */
  counts?: FakeCounts | null;
  /** AppView `indexedAt`. Default: createdAt if it is a string, else the account's createdAt. */
  indexedAt?: string;
  /** Extra record fields (embed, facets, ...). */
  extra?: Record<string, unknown>;
}

/** Posts generated from a few knobs. All index lists are 0-based, oldest post first. */
export interface GeneratedPosts {
  count: number;
  /** ISO time of the oldest post. */
  from: string;
  /** ISO time of the newest post; posts are spread evenly between `from` and `to`. Overrides `spacingMs`. */
  to?: string;
  /** Gap between consecutive posts. Default one day. */
  spacingMs?: number;
  /** Share of posts (0..1) that are replies to the previous post, spread evenly. Default 0. */
  replyShare?: number;
  /** Posts whose record has no createdAt. */
  missingCreatedAt?: readonly number[];
  /** Posts whose createdAt is malformed (cycles through a few kinds of bad value). */
  malformedCreatedAt?: readonly number[];
  /** Posts the AppView has no counts for (not indexed). */
  noCounts?: readonly number[];
  /** Counts for every post: a constant, or a function of the index (return null = not indexed). Default: a small formula. */
  counts?: FakeCounts | ((index: number) => FakeCounts | null);
  /** Post text. Default `Fake post <i>`. */
  text?: (index: number) => string;
}

/** A record in any collection. */
export interface FakeRecord {
  rkey?: string;
  cid?: string;
  value: Record<string, unknown>;
}

export interface FakeProfile {
  displayName?: string;
  description?: string;
  /** AppView counters. followsCount and postsCount default to the repo's follow and post record counts. */
  followersCount?: number;
  followsCount?: number;
  postsCount?: number;
  /** AppView profile createdAt. Default: the account's createdAt. */
  createdAt?: string;
  /** Write an `app.bsky.actor.profile/self` record from displayName/description. Default true when either is set. */
  record?: boolean;
}

export interface FakeAccountSpec {
  /** did:plc:fixture... or did:web:<host>.fixture.test */
  did: string;
  /** Current handle. Lowercase, ends with .fixture.test. */
  handle: string;
  /** PDS https origin, no trailing slash, e.g. https://pds.fixture.test */
  pds: string;
  /** Account creation time (first PLC operation). */
  createdAt: string;
  /** Earlier handles, oldest first; each was replaced at `until`. */
  pastHandles?: readonly { handle: string; until: string }[];
  profile?: FakeProfile;
  posts?: GeneratedPosts | readonly FakePost[];
  /**
   * Any other collections, by NSID (not app.bsky.feed.post: use `posts`).
   * A number generates that many simple records `{ $type, createdAt }`, one day apart from the account's createdAt.
   */
  collections?: Readonly<Record<string, number | readonly FakeRecord[]>>;
}

export interface FakeFailures {
  /** plc.directory answers 503 to everything. */
  plcDown?: boolean;
  /** The AppView answers 503 to everything. */
  appViewDown?: boolean;
  /** The AppView answers 429 with this Retry-After (seconds). By default resolveHandle is still answered. */
  appViewRateLimited?: { retryAfterSeconds: number; spareResolveHandle?: boolean };
  /** PDS origins that answer 503 to everything. */
  pdsDown?: readonly string[];
}

export interface FakeNetworkSpec {
  accounts: readonly FakeAccountSpec[];
  failures?: FakeFailures;
  /** Fixed delay before every response. Ends early (rejecting like fetch) if the request's signal aborts. */
  latencyMs?: number;
}

export interface FakeNetwork {
  /** Public, unauthenticated fetch. */
  readonly fetch: typeof fetch;
  /** Every URL requested through `fetch`, in order. */
  readonly calls: string[];
  /** Every URL requested through any `sessionFor(...).fetch`, in order (including refused ones). */
  readonly authCalls: string[];
  readonly spec: FakeNetworkSpec;
}

/** Shaped like auth's AuthSession, plus the URLs this session's fetch was asked for. */
export interface FakeSession extends AuthSession {
  readonly calls: string[];
}

// ---------------------------------------------------------------------------
// Building the served data
// ---------------------------------------------------------------------------

interface StoredRecord {
  uri: string;
  cid: string;
  value: Record<string, unknown>;
}
interface StoredPost extends StoredRecord {
  counts: FakeCounts | null;
  indexedAt: string;
}
interface BuiltAccount {
  spec: FakeAccountSpec;
  did: string;
  handle: string;
  pds: string;
  didDoc: Record<string, unknown>;
  audit: unknown[];
  /** NSID -> records, repo order (oldest first). Insertion order is the describeRepo order. */
  collections: Map<string, StoredRecord[]>;
  posts: StoredPost[];
  profileView: Record<string, unknown>;
}

const TID_CHARS = '234567abcdefghijklmnopqrstuvwxyz';
/** Deterministic, TID-shaped record key (13 base32-sortable chars). */
export function fakeTid(n: number): string {
  let s = '';
  let v = n;
  for (let i = 0; i < 13; i++) {
    s = TID_CHARS[v % 32]! + s;
    v = Math.floor(v / 32);
  }
  return s;
}

const MALFORMED = ['not a date', '2025-06-01 12:00:00', 1735689600000, '2025-13-01T00:00:00Z'] as const;

function defaultCounts(i: number): FakeCounts {
  return { likeCount: (i * 7) % 40, repostCount: (i * 3) % 8, replyCount: (i * 5) % 6, quoteCount: i % 3 };
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function expandPosts(spec: GeneratedPosts | readonly FakePost[] | undefined): readonly FakePost[] {
  if (!spec) return [];
  if (Array.isArray(spec)) return spec;
  const g = spec as GeneratedPosts;
  const from = Date.parse(g.from);
  if (!Number.isFinite(from)) throw new Error(`fake-network: posts.from is not a date: ${g.from}`);
  const spacing =
    g.to !== undefined && g.count > 1 ? (Date.parse(g.to) - from) / (g.count - 1) : (g.spacingMs ?? DAY_MS);
  const missing = new Set(g.missingCreatedAt ?? []);
  const malformed = [...(g.malformedCreatedAt ?? [])];
  const noCounts = new Set(g.noCounts ?? []);
  const share = Math.min(1, Math.max(0, g.replyShare ?? 0));
  const out: FakePost[] = [];
  for (let i = 0; i < g.count; i++) {
    const at = iso(from + Math.round(i * spacing));
    // Spread replies evenly: post i is a reply when the running share crosses an integer.
    const reply = i > 0 && Math.floor((i + 1) * share) > Math.floor(i * share);
    let createdAt: unknown = at;
    if (missing.has(i)) createdAt = undefined;
    const m = malformed.indexOf(i);
    if (m >= 0) createdAt = MALFORMED[m % MALFORMED.length];
    const counts = noCounts.has(i)
      ? null
      : typeof g.counts === 'function'
        ? g.counts(i)
        : (g.counts ?? defaultCounts(i));
    out.push({ createdAt, reply, counts, indexedAt: at, text: g.text ? g.text(i) : `Fake post ${i}` });
  }
  // A reply needs a parent: the first post never is one.
  if (out[0]) out[0].reply = false;
  return out;
}

function buildAccount(a: FakeAccountSpec): BuiltAccount {
  const pdsUrl = new URL(a.pds);
  if (pdsUrl.origin !== a.pds) throw new Error(`fake-network: pds must be a bare origin like https://pds.fixture.test, got ${a.pds}`);
  const did = a.did;
  const handle = a.handle.toLowerCase();
  const uri = (collection: string, rkey: string) => `at://${did}/${collection}/${rkey}`;
  const collections = new Map<string, StoredRecord[]>();
  const colIndex = (nsid: string) => {
    if (!collections.has(nsid)) collections.set(nsid, []);
    return [...collections.keys()].indexOf(nsid);
  };
  const cidFor = (nsid: string, i: number) => `bafyfakenet${String(colIndex(nsid)).padStart(3, '0')}r${String(i).padStart(7, '0')}`;
  const p = a.profile ?? {};

  // Profile record.
  if (p.record ?? (p.displayName !== undefined || p.description !== undefined)) {
    const value: Record<string, unknown> = { $type: PROFILE };
    if (p.displayName !== undefined) value.displayName = p.displayName;
    if (p.description !== undefined) value.description = p.description;
    colIndex(PROFILE);
    collections.get(PROFILE)!.push({ uri: uri(PROFILE, 'self'), cid: cidFor(PROFILE, 0), value });
  }

  // Posts.
  const posts: StoredPost[] = [];
  const postSpecs = expandPosts(a.posts);
  if (postSpecs.length > 0) colIndex(POST);
  postSpecs.forEach((ps, i) => {
    const rkey = ps.rkey ?? fakeTid(1000 + i);
    const value: Record<string, unknown> = { $type: POST, text: ps.text ?? `Fake post ${i}` };
    if (ps.createdAt !== undefined) value.createdAt = ps.createdAt;
    value.langs = ps.langs ?? ['en'];
    Object.assign(value, ps.extra);
    if (ps.reply) {
      const prev = posts[posts.length - 1];
      if (!prev) throw new Error('fake-network: the first post cannot be a reply');
      const parent = { uri: prev.uri, cid: prev.cid };
      const prevReply = prev.value.reply as { root?: unknown } | undefined;
      value.reply = { root: prevReply?.root ?? parent, parent };
    }
    const post: StoredPost = {
      uri: uri(POST, rkey),
      cid: ps.cid ?? cidFor(POST, i),
      value,
      counts: ps.counts === undefined ? defaultCounts(i) : ps.counts,
      indexedAt: ps.indexedAt ?? (typeof ps.createdAt === 'string' ? ps.createdAt : a.createdAt),
    };
    posts.push(post);
  });
  if (posts.length > 0) collections.set(POST, posts);

  // Everything else.
  const created = Date.parse(a.createdAt);
  for (const [nsid, recs] of Object.entries(a.collections ?? {})) {
    if (nsid === POST) throw new Error('fake-network: put posts in `posts`, not `collections`');
    colIndex(nsid);
    const list = collections.get(nsid)!;
    const start = list.length;
    const given: readonly FakeRecord[] =
      typeof recs === 'number'
        ? Array.from({ length: recs }, (_, i) => ({ value: { $type: nsid, createdAt: iso(created + (i + 1) * DAY_MS) } }))
        : recs;
    given.forEach((r, j) => {
      const i = start + j;
      list.push({ uri: uri(nsid, r.rkey ?? fakeTid(1000 + i)), cid: r.cid ?? cidFor(nsid, i), value: r.value });
    });
  }
  // describeRepo lists only collections that hold records.
  for (const [nsid, recs] of [...collections]) if (recs.length === 0) collections.delete(nsid);

  const didDoc = {
    '@context': ['https://www.w3.org/ns/did/v1'],
    id: did,
    alsoKnownAs: [`at://${handle}`],
    service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: a.pds }],
  };

  // PLC audit log: one operation per handle the account has had.
  const handles = [...(a.pastHandles ?? []).map((h) => h.handle.toLowerCase()), handle];
  const times = [a.createdAt, ...(a.pastHandles ?? []).map((h) => h.until)];
  const audit = handles.map((h, i) => ({
    did,
    operation: { type: 'plc_operation', alsoKnownAs: [`at://${h}`] },
    cid: `bafyfakeplcop${i + 1}`,
    nullified: false,
    createdAt: times[i],
  }));

  const profileView = {
    did,
    handle,
    displayName: p.displayName,
    followersCount: p.followersCount ?? 0,
    followsCount: p.followsCount ?? collections.get('app.bsky.graph.follow')?.length ?? 0,
    postsCount: p.postsCount ?? posts.length,
    createdAt: p.createdAt ?? a.createdAt,
  };

  return { spec: a, did, handle, pds: a.pds, didDoc, audit, collections, posts, profileView };
}

// ---------------------------------------------------------------------------
// Serving
// ---------------------------------------------------------------------------

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const xrpcError = (status: number, error: string, message = error) => json({ error, message }, status);

function toUrl(input: RequestInfo | URL): URL {
  return new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
}

function abortError(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('This operation was aborted', 'AbortError');
}

/** Wait `ms`, or reject at once (like fetch does) when `signal` aborts. */
function delay(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError(signal));
    if (ms <= 0) return resolve();
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(abortError(signal!));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function page<T>(list: readonly T[], q: URLSearchParams) {
  const limit = Math.max(1, Math.min(Number(q.get('limit') ?? 50) || 50, 100));
  const start = Math.max(0, Number(q.get('cursor') ?? 0) || 0);
  const slice = list.slice(start, start + limit);
  const next = start + limit < list.length ? String(start + limit) : undefined;
  return { slice, next };
}

type Handler = (url: URL, init: RequestInit | undefined, input: RequestInfo | URL) => Promise<Response>;
const internals = new WeakMap<FakeNetwork, { handle: Handler; accounts: Map<string, BuiltAccount> }>();

export function createFakeNetwork(spec: FakeNetworkSpec): FakeNetwork {
  const accounts = new Map<string, BuiltAccount>();
  for (const a of spec.accounts) {
    if (accounts.has(a.did)) throw new Error(`fake-network: duplicate account ${a.did}`);
    accounts.set(a.did, buildAccount(a));
  }
  const all = [...accounts.values()];
  const byHandle = new Map(all.map((a) => [a.handle, a]));
  const failures = spec.failures ?? {};
  const pdsDown = new Set(failures.pdsDown ?? []);
  const actor = (q: URLSearchParams) => {
    const v = q.get('actor') ?? '';
    return accounts.get(v) ?? byHandle.get(v.toLowerCase()) ?? null;
  };
  const postView = (a: BuiltAccount, p: StoredPost) => ({
    uri: p.uri,
    cid: p.cid,
    author: { did: a.did, handle: a.handle },
    record: p.value,
    indexedAt: p.indexedAt,
    ...p.counts,
  });

  function plc(url: URL): Response {
    if (failures.plcDown) return json({ message: 'Service Unavailable' }, 503);
    const parts = url.pathname.split('/').filter(Boolean);
    const a = accounts.get(decodeURIComponent(parts[0] ?? ''));
    if (a && a.did.startsWith('did:plc:')) {
      if (parts.length === 1) return json(a.didDoc);
      if (parts.length === 3 && parts[1] === 'log' && parts[2] === 'audit') return json(a.audit);
    }
    return json({ message: 'DID not registered' }, 404);
  }

  function appView(url: URL): Response {
    if (failures.appViewDown) return xrpcError(503, 'ServiceUnavailable');
    const rl = failures.appViewRateLimited;
    if (rl && !(rl.spareResolveHandle !== false && url.pathname.endsWith('/com.atproto.identity.resolveHandle'))) {
      return json({ error: 'RateLimitExceeded', message: 'Rate Limit Exceeded' }, 429, { 'retry-after': String(rl.retryAfterSeconds) });
    }
    const q = url.searchParams;
    switch (url.pathname) {
      case '/xrpc/com.atproto.identity.resolveHandle': {
        const a = byHandle.get((q.get('handle') ?? '').toLowerCase());
        return a ? json({ did: a.did }) : xrpcError(400, 'InvalidRequest', 'Unable to resolve handle');
      }
      case '/xrpc/app.bsky.actor.getProfile': {
        const a = actor(q);
        return a ? json(a.profileView) : xrpcError(400, 'InvalidRequest', 'Profile not found');
      }
      case '/xrpc/app.bsky.feed.getPosts': {
        const wanted = q.getAll('uris');
        if (wanted.length > 25) return xrpcError(400, 'InvalidRequest', 'Too many uris');
        const set = new Set(wanted);
        const posts: unknown[] = [];
        // Repo order per account (as the adapters' fixture does), not request order.
        for (const a of all) for (const p of a.posts) if (p.counts !== null && set.has(p.uri)) posts.push(postView(a, p));
        return json({ posts });
      }
      case '/xrpc/app.bsky.feed.getAuthorFeed': {
        const a = actor(q);
        if (!a) return xrpcError(400, 'InvalidRequest', 'Profile not found');
        const newestFirst = a.posts.filter((p) => p.counts !== null).reverse();
        const { slice, next } = page(newestFirst, q);
        return json({ feed: slice.map((p) => ({ post: postView(a, p) })), ...(next ? { cursor: next } : {}) });
      }
    }
    return xrpcError(404, 'MethodNotImplemented');
  }

  function pds(url: URL): Response | null {
    const here = all.filter((a) => a.pds === url.origin);
    if (here.length === 0) return null;
    if (pdsDown.has(url.origin)) return xrpcError(503, 'ServiceUnavailable');
    const q = url.searchParams;
    const a = here.find((x) => x.did === q.get('repo'));
    if (!a) return xrpcError(400, 'RepoNotFound', 'Could not find repo');
    if (url.pathname === '/xrpc/com.atproto.repo.describeRepo') {
      return json({ handle: a.handle, did: a.did, didDoc: a.didDoc, handleIsCorrect: true, collections: [...a.collections.keys()] });
    }
    if (url.pathname === '/xrpc/com.atproto.repo.listRecords') {
      const stored = a.collections.get(q.get('collection') ?? '');
      if (!stored) return json({ records: [] });
      // Like a real PDS: newest first by default, oldest first with reverse=true. `stored` is in
      // repo order (oldest first). Checked against the live server, 2026-12-09/10.
      const ordered = q.get('reverse') === 'true' ? stored : [...stored].reverse();
      const { slice, next } = page(ordered, q);
      return json({ records: slice, ...(next ? { cursor: next } : {}) });
    }
    return xrpcError(404, 'MethodNotImplemented');
  }

  function didWeb(url: URL): Response | null {
    if (url.pathname !== '/.well-known/did.json') return null;
    const a = accounts.get(`did:web:${url.host}`);
    return a ? json(a.didDoc) : null;
  }

  const handle: Handler = async (url, init, input) => {
    const signal = init?.signal ?? (typeof input === 'object' && 'signal' in input ? input.signal : undefined);
    await delay(spec.latencyMs ?? 0, signal ?? undefined);
    if (url.origin === PLC_ORIGIN) return plc(url);
    if (url.origin === APPVIEW_ORIGIN) return appView(url);
    const res = didWeb(url) ?? pds(url);
    if (res) return res;
    // Unknown host: behave like a DNS failure.
    throw new TypeError('fetch failed');
  };

  const calls: string[] = [];
  const network: FakeNetwork = {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = toUrl(input);
      calls.push(url.href);
      return handle(url, init, input);
    }) as typeof fetch,
    calls,
    authCalls: [],
    spec,
  };
  internals.set(network, { handle, accounts });
  return network;
}

/**
 * A signed-in session for one account of the network, shaped like auth's
 * AuthSession. Its fetch, like the real one, only talks to that account's PDS
 * origin and refuses anything else with a TypeError (nothing is sent).
 */
export function sessionFor(network: FakeNetwork, did: string, opts: { signedInAt?: string } = {}): FakeSession {
  const inner = internals.get(network);
  if (!inner) throw new Error('fake-network: not a network made by createFakeNetwork');
  const a = inner.accounts.get(did);
  if (!a) throw new Error(`fake-network: no account ${did} in this network`);
  const info: SessionInfo = {
    status: 'signed-in',
    did: a.did,
    handle: a.handle,
    pdsUrl: a.pds,
    authServer: a.pds,
    scopes: ['atproto'],
    signedInAt: opts.signedInAt ?? '2026-01-01T00:00:00.000Z',
  };
  const calls: string[] = [];
  const sessionFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = toUrl(input);
    calls.push(url.href);
    network.authCalls.push(url.href);
    if (url.origin !== a.pds) throw new TypeError('session fetch: refused a request outside this account\'s PDS');
    return inner.handle(url, init, input);
  }) as typeof fetch;
  return { info, fetch: sessionFetch, calls };
}
