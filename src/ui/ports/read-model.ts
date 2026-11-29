/**
 * ui port: the read model. Spec: transition/ui/SPEC.md §6.
 *
 * Facts about ONE read of ONE account, in the UI's own words (§2 glossary). Translators in
 * src/ui/sources/ build it from suppliers' outputs; presenters in src/ui/present/ turn it into the
 * words on screen. Rules:
 *   - Facts only: values, statuses and reason codes. No user-facing sentences
 *     (the one exception is `Problem.detail`, a supplier's own user-safe message shown as quoted text).
 *   - Additive: totals and denominators, never only averages, so reads can be combined (§5.3).
 *   - Plain JSON. `null` means unknown or not supplied; there are no optional properties.
 *   - No imports: suppliers' types never appear here.
 */

/** How much of a value was observed. */
export type Status = 'complete' | 'partial' | 'unknown' | 'not-available';

/** Why a value is partial, unknown or not available. Presenters own the words for each code. */
export type ReasonCode =
  | 'record-cap' // the read stopped at its per-collection record limit
  | 'read-error' // the read failed for this collection or source
  | 'cancelled' // the read was cancelled before it finished
  | 'not-indexed' // the public index (AppView) did not report it
  | 'no-supplier' // no module provides this yet
  | 'analysis-failed' // records were read, but the calculation did not run or failed
  | 'not-checked' // the check could not be performed
  | 'not-read'; // present in the repository, but SocialLens did not read it (an app it does not analyse)

/** A number with its honesty label. `value: null` is unknown, never zero. */
export interface Count {
  value: number | null;
  status: Status;
  reason: ReasonCode | null;
}

/** A user-safe issue from any supplier. */
export interface Problem {
  severity: 'error' | 'warning' | 'info';
  /** The supplier's issue code; presenters choose the headline wording from it. */
  code: string;
  /** Collection NSID or source the problem concerns, or null. */
  where: string | null;
  /**
   * The supplier's own user-safe message, shown as quoted text, never as markup. Empty when the UI
   * raised the problem itself (presenters then word it from `code`).
   */
  detail: string;
  retryable: boolean;
}

/** One app known to the registry, in UI terms. Produced by the registry translator. */
export interface AppInfo {
  appId: string; // reversed-domain prefix, e.g. "app.bsky"
  appName: string; // display name, e.g. "Bluesky"
  analysed: boolean; // SocialLens analyses this app's records
  collections: string[]; // NSIDs present in the repo for this app
}

export interface CollectionFacts {
  nsid: string;
  appId: string;
  /** From the registry; null until it is available (presenters then show `appId`). */
  appName: string | null;
  /** From the registry; null until it is available. */
  analysed: boolean | null;
  count: Count;
}

export interface SubjectFacts {
  handle: string | null;
  handleCheck: 'confirmed' | 'not-confirmed' | 'not-checked';
  /** https origin of the account's hosting server (PDS), or null. */
  pdsOrigin: string | null;
  createdAt: string | null; // ISO, UTC
  /** Past handles, oldest first. null = unknown. */
  pastHandles: { handle: string; firstSeenAt: string }[] | null;
}

/** Posting facts from analytics. Counts other than `posts` describe observed posts only. */
export interface PostingFacts {
  /** Posts including replies, with the completeness of the post read. */
  posts: Count;
  originals: number;
  replies: number;
  unknownReplyStatus: number;
  /** Observed posts without a usable date: counted in `posts`, absent from `byUtcDay`. */
  undated: number;
  /** Observed posts per UTC day, ascending. Only days with at least one post. */
  byUtcDay: { date: string; posts: number }[];
}

export type EngagementMetricId = 'likes' | 'reposts' | 'replies' | 'quotes';

/** One engagement metric. Presenters compute averages as total ÷ measuredPosts. */
export interface EngagementMetricFacts {
  total: Count;
  /** Posts with a known value for this metric (the denominator). */
  measuredPosts: number;
}

export interface EngagementFacts {
  /** Posts read, for "k of N posts read had a known count". null = unknown. */
  postsRead: number | null;
  metrics: Record<EngagementMetricId, EngagementMetricFacts>;
}

/** A privacy observation's evidence (spec US-6.5, Gap G-4). Title, limitation and action are presenter words. */
export interface ObservationFacts {
  id: string; // e.g. "public-blocks"
  count: Count;
  earliest: string | null; // ISO, UTC
  latest: string | null; // ISO, UTC
  /** at:// URIs of a few records from the user's own repo, shown as text. */
  sampleUris: string[];
}

/** What a contacted server is: the account's own hosting server, the public account directory, or the public Bluesky index. */
export type ServerRole = 'hosting-server' | 'account-directory' | 'public-index';

/** Everything the screens can show for one read of one account. */
export interface ReadModel {
  did: string;
  origin: 'live' | 'demo';
  readAt: string; // ISO, UTC
  subject: SubjectFacts;
  /**
   * How many collections the repository has. Unknown when the repository's collection list could
   * not be read, so an empty `collections` is never mistaken for an empty repository.
   */
  collectionTotal: Count;
  /** One per collection in the repo that is known. */
  collections: CollectionFacts[];
  /** null = analytics did not run or failed. */
  posting: PostingFacts | null;
  /** null = analytics did not run or failed. */
  engagement: EngagementFacts | null;
  /** null = no supplier yet (Gap G-4). */
  observations: ObservationFacts[] | null;
  problems: Problem[];
  /** Servers this read contacted, with what each one is, for "servers contacted" (US-9.1). Empty for demo data. */
  contacted: { role: ServerRole; origin: string }[];
}
