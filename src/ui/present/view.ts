/**
 * Shared view-model building blocks for every page (spec §5.2). Plain JSON. Every string is final,
 * user-facing text: renderers print it as given and never format or reword it.
 *
 * Conventions:
 *   - `code` holds technical detail (an NSID, a DID, an app id), shown second and in a code style.
 *   - `href` is set only for https links; a renderer links nothing else.
 */

/** "What this shows" plus the text behind the info control (US-14.2). */
export interface SectionHelp {
  whatThisShows: string;
  info: string;
}

/** One label/value pair, e.g. on the identity card. */
export interface FactView {
  label: string;
  /** Plain text; never empty ("Unknown" when unknown). */
  value: string;
  /** Technical detail shown after the value, e.g. a DID. */
  code: string | null;
  /** https only. */
  href: string | null;
  /** A caveat about the value, e.g. that a handle is not confirmed. */
  note: string | null;
}

/**
 * A page a view model can link to. The same ids as ui-state's PageId; kept here so ui-present does
 * not depend on ui-state, and checked equal at compile time in overview.test.ts.
 */
export type PageLinkTarget = 'overview' | 'privacy' | 'activity' | 'engagement' | 'accounts';

export interface PageLink {
  page: PageLinkTarget;
  label: string;
}

/** A count in words, with its honesty label (US-11.1). */
export interface CountView {
  /** "840", "At least 1,000", "None", "Unknown", "Not read". Never "0" for an unknown. */
  valueText: string;
  /** "" for an ordinary complete value; "Partial", "Unknown", "Not read" otherwise. */
  statusText: string;
  /** Why the value is not complete, and what to do next (US-14.4). null when complete. */
  reasonText: string | null;
}
