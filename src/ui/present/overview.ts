/**
 * Presenter for the Overview page (spec US-5, task T6b): one screen that answers "what's public
 * about me and what have I done". Pure: reads in scope → view model.
 *
 * Reads only the ReadModel and shared helpers, never another page's presenter (spec §5.2 rule 1).
 * The blocks highlight comes from derive/blocks.ts, the same source as What's public (US-5.2).
 */
import type { CollectionFacts, Count, ReadModel } from '../ports/read-model';
import { blockCount, BLOCKS_WORDS, hasPublicBlocks, hasRecords } from './derive/blocks';
import { formatCount, formatUtcDateTime } from './format';
import type { PageLink, SectionHelp } from './view';
import { collectionWords, countNoun, countWords, HANDLE_CHECK_NOTES, reasonWords, UNKNOWN_APP_NAME } from './words';

export interface OverviewRecordsView {
  help: SectionHelp;
  totalText: string;
  statusText: string;
  reasonText: string | null;
  /** The three largest kinds of records. */
  top: { id: string; name: string; code: string; valueText: string; statusText: string }[];
  link: PageLink;
}

export interface OverviewPostingView {
  help: SectionHelp;
  /** false when posting facts are missing (analysis failed or not supplied yet), US-5.3. */
  available: boolean;
  headline: string;
  statusText: string;
  breakdown: string | null;
  reasonText: string | null;
}

export interface OverviewHighlightsView {
  help: SectionHelp;
  items: { id: string; title: string; text: string }[];
  /** Shown when there are no items, saying why. */
  emptyText: string | null;
  link: PageLink;
}

export interface OverviewAccountView {
  did: string;
  heading: string;
  readAtText: string;
  identity: { handle: string; note: string | null; code: string };
  records: OverviewRecordsView;
  posting: OverviewPostingView;
  highlights: OverviewHighlightsView;
  coverage: { text: string; link: PageLink };
}

export interface OverviewViewModel {
  title: string;
  intro: string;
  accounts: OverviewAccountView[];
}

const MAX_TOP = 3;
const MAX_HIGHLIGHTS = 3;
const LIST_UNREAD = 'The list of your records could not be read. Try "Read again" on the Accounts page.';

const RECORDS_HELP: SectionHelp = {
  whatThisShows: 'How many public records your account has, and the largest kinds.',
  info: 'Every like, follow, block and post is a public record that anyone can list. The full list is on the What’s public page.',
};
const POSTING_HELP: SectionHelp = {
  whatThisShows: 'How many posts and replies were read from your account.',
  info: 'Counted from the posts SocialLens read. A reply is a post that answers someone else’s post.',
};
const HIGHLIGHTS_HELP: SectionHelp = {
  whatThisShows: 'Things anyone can learn about you from what was read.',
  info: 'These come from your own public records. Each one is explained, with its evidence, on the What’s public page.',
};

export function presentOverview(reads: readonly ReadModel[]): OverviewViewModel {
  return {
    title: 'Overview',
    intro: 'A summary of what is public about your account and what you have posted.',
    accounts: reads.map(accountView),
  };
}

function accountView(read: ReadModel): OverviewAccountView {
  const handle = read.subject.handle;
  return {
    did: read.did,
    heading: handle ?? 'Account without a handle',
    readAtText: `Read ${formatUtcDateTime(read.readAt)}`,
    identity: {
      handle: handle ?? 'Account without a handle',
      note: handle === null ? null : HANDLE_CHECK_NOTES[read.subject.handleCheck],
      code: read.did,
    },
    records: recordsView(read),
    posting: postingView(read),
    highlights: highlightsView(read),
    coverage: { text: coverageText(read), link: { page: 'accounts', label: 'See what was read' } },
  };
}

// ---------------------------------------------------------------------------

/** Collections SocialLens tried to read (not the ones it deliberately skips). */
const attempted = (read: ReadModel): CollectionFacts[] => read.collections.filter((c) => c.count.reason !== 'not-read');

function recordsView(read: ReadModel): OverviewRecordsView {
  const link: PageLink = { page: 'privacy', label: 'See what’s public' };
  if (read.collectionTotal.value === null) {
    return { help: RECORDS_HELP, totalText: 'Unknown', statusText: 'Unknown', reasonText: LIST_UNREAD, top: [], link };
  }

  const counted = attempted(read);
  const total = counted.reduce((n, c) => n + (c.count.value ?? 0), 0);
  const allComplete = counted.every((c) => c.count.status === 'complete') && read.collectionTotal.status === 'complete';
  const noun = (n: number) => `public record${n === 1 ? '' : 's'}`;

  const top = counted
    .filter((c) => (c.count.value ?? 0) > 0)
    .sort((a, b) => (b.count.value ?? 0) - (a.count.value ?? 0) || collectionWords(a.nsid).order - collectionWords(b.nsid).order)
    .slice(0, MAX_TOP)
    .map((c) => {
      const words = countWords(c.count);
      return { id: c.nsid, name: collectionWords(c.nsid).name, code: c.nsid, valueText: words.valueText, statusText: words.statusText };
    });

  if (allComplete) {
    return {
      help: RECORDS_HELP,
      totalText: total === 0 ? 'No public records yet' : `${formatCount(total)} ${noun(total)}`,
      statusText: '',
      reasonText: null,
      top,
      link,
    };
  }
  return {
    help: RECORDS_HELP,
    totalText: `At least ${formatCount(total)} ${noun(total)}`,
    statusText: 'Partial',
    reasonText: 'Some kinds of records could not be fully read, so there may be more. See What’s public for details.',
    top,
    link,
  };
}

function postingView(read: ReadModel): OverviewPostingView {
  const p = read.posting;
  if (p === null) {
    const failed = read.problems.some((x) => x.code === 'analysis-failed');
    return {
      help: POSTING_HELP,
      available: false,
      headline: 'Not available',
      statusText: 'Not available',
      breakdown: null,
      reasonText: reasonWords(failed ? 'analysis-failed' : 'no-supplier', null),
    };
  }

  const words = countWords(p.posts);
  const headline =
    p.posts.value === null ? words.valueText : p.posts.status === 'complete' && p.posts.value === 0 ? 'No posts yet' : countNoun(p.posts, 'post or reply', 'posts and replies');
  const parts = [
    `${formatCount(p.originals)} original post${p.originals === 1 ? '' : 's'}`,
    `${formatCount(p.replies)} repl${p.replies === 1 ? 'y' : 'ies'}`,
    ...(p.unknownReplyStatus > 0 ? [`${formatCount(p.unknownReplyStatus)} not classified`] : []),
  ];
  return {
    help: POSTING_HELP,
    available: true,
    headline,
    statusText: words.statusText,
    breakdown: (p.posts.value ?? 0) === 0 ? null : parts.join(', '),
    reasonText: words.reasonText,
  };
}

function highlightsView(read: ReadModel): OverviewHighlightsView {
  const link: PageLink = { page: 'privacy', label: 'Review what’s public' };
  if (read.collectionTotal.value === null) {
    return { help: HIGHLIGHTS_HELP, items: [], emptyText: 'Highlights need the list of your records, which could not be read.', link };
  }

  const countOf = (nsid: string): Count | null => read.collections.find((c) => c.nsid === nsid)?.count ?? null;
  const items: OverviewHighlightsView['items'] = [];

  const blocks = blockCount(read);
  if (hasPublicBlocks(blocks)) items.push({ id: 'public-blocks', title: BLOCKS_WORDS.heading, text: countNoun(blocks, 'block', 'blocks') });

  const likes = countOf('app.bsky.feed.like');
  if (hasRecords(likes)) items.push({ id: 'public-likes', title: 'Your likes are public', text: countNoun(likes, 'like', 'likes') });

  const follows = countOf('app.bsky.graph.follow');
  if (hasRecords(follows)) items.push({ id: 'public-follows', title: 'Your follows are public', text: countNoun(follows, 'follow', 'follows') });

  const otherApps = [...new Set(read.collections.filter((c) => c.analysed !== true).map((c) => c.appName ?? UNKNOWN_APP_NAME))];
  if (otherApps.length > 0) items.push({ id: 'other-apps', title: 'Other apps store data in your repository', text: otherApps.join(', ') });

  const shown = items.slice(0, MAX_HIGHLIGHTS);
  if (shown.length > 0) return { help: HIGHLIGHTS_HELP, items: shown, emptyText: null, link };

  const someUnknown = [blocks, likes, follows].some((c) => c !== null && c.value === null);
  return {
    help: HIGHLIGHTS_HELP,
    items: [],
    emptyText: someUnknown
      ? 'No highlights: some kinds of records could not be read. Try "Read again" on the Accounts page.'
      : 'No likes, follows or blocks were found in what was read.',
    link,
  };
}

function coverageText(read: ReadModel): string {
  if (read.collectionTotal.value === null) return LIST_UNREAD;
  const tried = attempted(read);
  const complete = tried.filter((c) => c.count.status === 'complete').length;
  if (tried.length === 0) return 'There were no records to read.';
  if (complete === tried.length) return `All ${tried.length} kind${tried.length === 1 ? '' : 's'} of records were read completely.`;
  return `${complete} of ${tried.length} kinds of records were read completely.`;
}
