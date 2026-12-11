/**
 * The words for facts (spec §2 "fact vs words"). Translators produce codes; this file turns them
 * into sentences. Shared by every page so the same fact always reads the same way.
 */
import type { Count, ReasonCode, SubjectFacts } from '../ports/read-model';
import { AT_LEAST_PREFIX, formatCount, UNKNOWN_TEXT } from './format';
import type { CountView } from './view';

const READ_AGAIN = 'Try "Read again" on the Accounts page.';

/** Why a value is not complete, and what to do next (US-14.4). */
export function reasonWords(reason: ReasonCode | null, value: number | null): string {
  switch (reason) {
    case 'record-cap':
      return value === null
        ? 'SocialLens stopped at its record limit, so there may be more.'
        : `SocialLens stopped at its ${formatCount(value)}-record limit, so there may be more.`;
    case 'read-error':
      return `This could not be read. ${READ_AGAIN}`;
    case 'cancelled':
      return `The read was cancelled before this finished. ${READ_AGAIN}`;
    case 'not-indexed':
      return 'The public Bluesky index did not report this. This is often temporary.';
    case 'no-supplier':
      return 'SocialLens cannot show this yet.';
    case 'analysis-failed':
      return `The calculation did not finish. ${READ_AGAIN}`;
    case 'not-checked':
      return 'SocialLens could not check this.';
    case 'not-read':
      return 'SocialLens does not read records from this app.';
    case null:
      return `SocialLens could not read all of this. ${READ_AGAIN}`;
  }
}

/** A count of records in words (US-11.1): "None" for a confirmed zero, never "0" for an unknown. */
export function countWords(count: Count): CountView {
  switch (count.status) {
    case 'complete':
      if (count.value === null) return { valueText: UNKNOWN_TEXT, statusText: 'Unknown', reasonText: reasonWords(count.reason, null) };
      return { valueText: count.value === 0 ? 'None' : formatCount(count.value), statusText: '', reasonText: null };
    case 'partial':
      return {
        valueText: count.value === null ? UNKNOWN_TEXT : AT_LEAST_PREFIX + formatCount(count.value),
        statusText: 'Partial',
        reasonText: reasonWords(count.reason, count.value),
      };
    case 'unknown':
      return { valueText: UNKNOWN_TEXT, statusText: 'Unknown', reasonText: reasonWords(count.reason, null) };
    case 'not-available':
      return count.reason === 'not-read'
        ? { valueText: 'Not read', statusText: 'Not read', reasonText: reasonWords('not-read', null) }
        : { valueText: 'Not available', statusText: 'Not available', reasonText: reasonWords(count.reason, null) };
  }
}

/** "7 blocks", "1 block", "At least 1,000 blocks". */
export function countNoun(count: Count, singular: string, plural: string): string {
  const n = count.value ?? 0;
  const noun = n === 1 ? singular : plural;
  return count.status === 'partial' ? `${AT_LEAST_PREFIX}${formatCount(n)} ${noun}` : `${formatCount(n)} ${noun}`;
}

export const HANDLE_CHECK_NOTES: Record<SubjectFacts['handleCheck'], string | null> = {
  confirmed: null,
  'not-confirmed': 'Not confirmed: this handle does not point back to this account.',
  'not-checked': 'Not checked: SocialLens could not confirm this handle points to this account.',
};

// ---------------------------------------------------------------------------
// Collections: a friendly name and what anyone can see from it (US-6.2).
// The order here is the display order within the Bluesky group.
// ---------------------------------------------------------------------------

const KNOWN_COLLECTIONS: readonly { nsid: string; name: string; meaning: string }[] = [
  { nsid: 'app.bsky.actor.profile', name: 'Profile', meaning: 'Your display name, description and pictures are public.' },
  { nsid: 'app.bsky.feed.post', name: 'Posts', meaning: 'Anyone can list every post and reply you published.' },
  { nsid: 'app.bsky.feed.like', name: 'Likes', meaning: 'Anyone can list every post you liked.' },
  { nsid: 'app.bsky.feed.repost', name: 'Reposts', meaning: 'Anyone can list every post you reposted.' },
  { nsid: 'app.bsky.graph.block', name: 'Blocks', meaning: 'Anyone can list every account you blocked.' },
  { nsid: 'app.bsky.graph.follow', name: 'Follows', meaning: 'Anyone can list every account you follow.' },
  { nsid: 'app.bsky.graph.list', name: 'Lists', meaning: 'Anyone can see the lists you created.' },
  { nsid: 'app.bsky.graph.listitem', name: 'List members', meaning: 'Anyone can see who you added to your lists.' },
  { nsid: 'app.bsky.graph.starterpack', name: 'Starter packs', meaning: 'Anyone can see the starter packs you created.' },
  { nsid: 'app.bsky.feed.generator', name: 'Feeds', meaning: 'Anyone can see the feeds you created.' },
  { nsid: 'app.bsky.feed.threadgate', name: 'Reply settings', meaning: 'Anyone can see who you allow to reply to your posts.' },
  { nsid: 'app.bsky.feed.postgate', name: 'Quote settings', meaning: 'Anyone can see who you allow to quote your posts.' },
];

export function collectionWords(nsid: string): { name: string; meaning: string; order: number } {
  const index = KNOWN_COLLECTIONS.findIndex((c) => c.nsid === nsid);
  if (index >= 0) return { ...KNOWN_COLLECTIONS[index]!, order: index };
  const last = nsid.split('.').pop() ?? nsid;
  const word = last.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return {
    name: `${word.charAt(0).toUpperCase()}${word.slice(1)} records`,
    meaning: 'Records of this kind are public: anyone can list them.',
    order: KNOWN_COLLECTIONS.length,
  };
}

export const APP_NOTES = {
  analysed: null,
  notAnalysed: 'Present in your repository. SocialLens does not analyse this app.',
  unknown: 'Present in your repository. SocialLens cannot tell whether it analyses this app.',
} as const;

export const UNKNOWN_APP_NAME = 'An app SocialLens does not recognise';

// ---------------------------------------------------------------------------
// Problems: a supplier's own message is shown as given; a problem SocialLens raised itself (empty
// detail) is worded from its code. Shared by the Accounts page and the read-failed screen.
// ---------------------------------------------------------------------------

const UI_PROBLEM_WORDS: Record<string, string> = {
  'session-mismatch': 'The data read belongs to a different account, so it was not shown.',
  'not-found': 'The account could not be found.',
  'session-expired': 'Your session ended. Sign in again to continue.',
  'analysis-failed': reasonWords('analysis-failed', null),
  'record-cap': 'SocialLens reached its record reading limit. More records may exist than this report shows.',
  'not-indexed': 'Some posts had missing interaction counts. Each metric uses only posts with a known count.',
};

/** The text to show for a problem while reading. */
export function readProblemText(problem: { code: string; detail: string }): string {
  return problem.detail !== '' ? problem.detail : (UI_PROBLEM_WORDS[problem.code] ?? 'Something went wrong while reading.');
}
