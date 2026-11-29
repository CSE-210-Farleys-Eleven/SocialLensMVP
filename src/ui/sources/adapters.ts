/**
 * Translator: adapters `AdapterResult` → the read-model facts the adapters can supply
 * (spec §7, task T4). The only file in the UI that knows the adapters' shapes.
 *
 * Facts only (spec §2 "fact vs words"): values, statuses, reason codes, and suppliers' own
 * messages passed through as `Problem.detail`. No user-facing sentences are written here.
 * Never throws; a result that cannot be used is returned as data.
 */
import type { AdapterIssue, AdapterResult, CoverageEntry, IdentityItem } from '../../adapters/contract';
import type { AppInfo, CollectionFacts, Count, Problem, ReadModel, ReasonCode, ServerRole, SubjectFacts } from '../ports/read-model';

/** The part of a ReadModel the adapters supply. Posting, engagement and observations come from other translators. */
export type AdapterFacts = Pick<
  ReadModel,
  'did' | 'origin' | 'readAt' | 'subject' | 'collectionTotal' | 'collections' | 'problems' | 'contacted'
>;

export type AdapterTranslation = { kind: 'facts'; facts: AdapterFacts } | { kind: 'unusable'; problem: Problem };

export interface AdapterTranslationOptions {
  /** The signed-in account that was requested. A result about any other account is refused (self-only). */
  expectedDid: string;
  /** From the registry translator; null when the registry is unavailable. */
  apps: AppInfo[] | null;
  /** The endpoints the adapters were configured with, for "servers contacted". */
  endpoints: { plcDirectory: string; appView: string };
}

/** A collection NSID: at least three dot-separated segments. Excludes labels like "engagement" and "(all)". */
const NSID = /^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z0-9-]+){2,}$/;
/** The adapters' label for "listing the repository's collections". */
const REPO_LISTING = '(all)';

const REASONS: Record<NonNullable<CoverageEntry['reason']>, ReasonCode> = {
  'record-cap': 'record-cap',
  error: 'read-error',
  aborted: 'cancelled',
  'not-indexed': 'not-indexed',
};

const RANK: Record<Count['status'], number> = { unknown: 0, 'not-available': 0, partial: 1, complete: 2 };

export function fromAdapterResult(result: AdapterResult, opts: AdapterTranslationOptions): AdapterTranslation {
  const identityItem = result.items.find((i): i is IdentityItem => i.kind === 'identity');
  const did = result.subject.did ?? identityItem?.did ?? null;

  if (did === null) {
    const firstError = result.issues.find((i) => i.severity === 'error');
    return {
      kind: 'unusable',
      problem: firstError ? toProblem(firstError) : uiProblem('not-found', true),
    };
  }
  if (did !== opts.expectedDid) return { kind: 'unusable', problem: uiProblem('session-mismatch', false) };

  const identity = identityItem?.did === did ? identityItem : undefined;
  const origin = isDemo(result) ? 'demo' : 'live';
  const subject = subjectOf(result, identity);
  const collections = collectionsOf(result.coverage, opts.apps);

  return {
    kind: 'facts',
    facts: {
      did,
      origin,
      readAt: result.fetchedAt,
      subject,
      collectionTotal: collectionTotalOf(result.coverage, collections.length),
      collections,
      problems: result.issues.map(toProblem),
      contacted: origin === 'demo' ? [] : contactedOf(result, did, identity, subject.pdsOrigin, opts.endpoints),
    },
  };
}

// ---------------------------------------------------------------------------

function isDemo(result: AdapterResult): boolean {
  return (
    result.adapters.includes('fixtures') ||
    result.coverage.some((c) => c.source === 'fixtures') ||
    result.items.some((i) => i.source === 'fixtures')
  );
}

function subjectOf(result: AdapterResult, identity: IdentityItem | undefined): SubjectFacts {
  return {
    handle: identity?.handle ?? result.subject.handle ?? null,
    handleCheck: identity?.handleVerified === true ? 'confirmed' : identity?.handleVerified === false ? 'not-confirmed' : 'not-checked',
    pdsOrigin: originOrText(identity?.pdsUrl ?? result.subject.pdsUrl ?? null),
    createdAt: identity?.createdAt ?? null,
    pastHandles: identity?.handleHistory?.map((h) => ({ handle: h.handle, firstSeenAt: h.firstSeenAt })) ?? null,
  };
}

/** An https URL becomes its origin. Anything else is passed on unchanged, as text; presenters never link it (US-11.2). */
function originOrText(url: string | null): string | null {
  if (url === null) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.origin : url;
  } catch {
    return url;
  }
}

function countOf(entry: CoverageEntry): Count {
  if (entry.complete) return { value: entry.fetched, status: 'complete', reason: null };
  const reason = entry.reason ? REASONS[entry.reason] : 'read-error';
  return entry.fetched > 0 ? { value: entry.fetched, status: 'partial', reason } : { value: null, status: 'unknown', reason };
}

function appFor(nsid: string, apps: AppInfo[] | null): AppInfo | undefined {
  if (!apps) return undefined;
  return apps.find((a) => a.collections.includes(nsid)) ?? apps.find((a) => nsid.startsWith(`${a.appId}.`));
}

function collectionsOf(coverage: readonly CoverageEntry[], apps: AppInfo[] | null): CollectionFacts[] {
  const byNsid = new Map<string, CollectionFacts>();
  const facts = (nsid: string, count: Count): CollectionFacts => {
    const app = appFor(nsid, apps);
    return {
      nsid,
      appId: app?.appId ?? nsid.split('.').slice(0, 2).join('.'),
      appName: app?.appName ?? null,
      analysed: app?.analysed ?? null,
      count,
    };
  };

  for (const entry of coverage) {
    if (!NSID.test(entry.collection)) continue;
    const count = countOf(entry);
    const seen = byNsid.get(entry.collection);
    // The same collection reported twice: the less complete report wins (never overstate).
    if (!seen || RANK[count.status] < RANK[seen.count.status]) byNsid.set(entry.collection, facts(entry.collection, count));
  }

  // Collections the registry found in the repository but that were not read.
  for (const app of apps ?? []) {
    for (const nsid of app.collections) {
      if (byNsid.has(nsid)) continue;
      const count: Count = app.analysed
        ? { value: null, status: 'unknown', reason: 'read-error' } // meant to be read, but no report came back
        : { value: null, status: 'not-available', reason: 'not-read' }; // an app SocialLens does not analyse
      byNsid.set(nsid, facts(nsid, count));
    }
  }

  return [...byNsid.values()].sort((a, b) => (a.nsid < b.nsid ? -1 : a.nsid > b.nsid ? 1 : 0));
}

function collectionTotalOf(coverage: readonly CoverageEntry[], known: number): Count {
  const listing = coverage.find((c) => c.collection === REPO_LISTING && !c.complete);
  if (listing) return { value: null, status: 'unknown', reason: listing.reason ? REASONS[listing.reason] : 'read-error' };
  return { value: known, status: 'complete', reason: null };
}

function contactedOf(
  result: AdapterResult,
  did: string,
  identity: IdentityItem | undefined,
  pdsOrigin: string | null,
  endpoints: AdapterTranslationOptions['endpoints'],
): ReadModel['contacted'] {
  const out: ReadModel['contacted'] = [];
  const add = (role: ServerRole, origin: string) => {
    if (!out.some((s) => s.origin === origin)) out.push({ role, origin });
  };
  if (result.adapters.includes('atproto')) {
    if (pdsOrigin?.startsWith('https://')) add('hosting-server', pdsOrigin);
    const isPlc = identity ? identity.didMethod === 'plc' : did.startsWith('did:plc:');
    if (isPlc) add('account-directory', endpoints.plcDirectory);
  }
  if (result.adapters.includes('bluesky')) add('public-index', endpoints.appView);
  return out;
}

function toProblem(issue: AdapterIssue): Problem {
  return {
    severity: issue.severity,
    code: issue.code,
    where: issue.collection ?? null,
    detail: issue.message,
    retryable: issue.retryable,
  };
}

/** A problem the UI raises itself: no supplier message (presenters word it from the code). */
function uiProblem(code: string, retryable: boolean): Problem {
  return { severity: 'error', code, where: null, detail: '', retryable };
}
