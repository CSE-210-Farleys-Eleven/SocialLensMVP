/**
 * Presenter for the Accounts page (spec US-9, US-3.1; task T16): exactly what was read and
 * contacted, per account. Pure: reads in scope → view model. Replaces the old coverageSection
 * mapper. Accounts are never combined (spec §5.3).
 *
 * Nothing on this page is a link: technical ids and server addresses are `code`, shown as text.
 */
import type { Problem, ReadModel, ServerRole } from '../ports/read-model';
import { coverageSentence, LIST_UNREAD } from './derive/coverage';
import { formatUtcDateTime } from './format';
import type { SectionHelp } from './view';
import { collectionWords, countWords, reasonWords } from './words';

export interface AccountsAccountView {
  did: string;
  heading: string;
  readAtText: string;
  /** "5 of 8 kinds of records were read completely." Same words as the Overview. */
  summaryText: string;
  collections: {
    help: SectionHelp;
    rows: { name: string; code: string; statusText: string; valueText: string; reasonText: string | null }[];
    emptyText: string | null;
  };
  problems: {
    help: SectionHelp;
    /** Errors first, then warnings, then notes; stable within each. */
    rows: { severityText: string; text: string; where: string | null; code: string | null }[];
    emptyText: string | null;
  };
  /** Each server by what it is, with its address as technical detail. */
  servers: { help: SectionHelp; rows: { name: string; code: string }[]; emptyText: string | null };
  /** Button labels and the note under the leave button (US-9.2, US-3.1). */
  actions: { readAgain: string; leave: string; leaveNote: string };
}

export interface AccountsViewModel {
  title: string;
  intro: string;
  accounts: AccountsAccountView[];
}

const COLLECTIONS_HELP: SectionHelp = {
  whatThisShows: 'Every kind of record SocialLens tried to read, and whether it read all of it.',
  info: 'Numbers elsewhere are only as complete as this table. "Partial" means the read stopped early; "Unknown" means it failed.',
};
const PROBLEMS_HELP: SectionHelp = {
  whatThisShows: 'Anything that went wrong while reading, most serious first.',
  info: 'Messages from the services SocialLens asked are shown as they were given.',
};
const SERVERS_HELP: SectionHelp = {
  whatThisShows: 'The servers this read contacted.',
  info: 'SocialLens reads only from your own hosting server and public services. It writes nothing and stores nothing.',
};

const SERVER_WORDS: Record<ServerRole, string> = {
  'hosting-server': 'Your hosting server',
  'account-directory': 'Public account directory',
  'public-index': 'Public Bluesky index',
};

const SEVERITY_ORDER: Record<Problem['severity'], number> = { error: 0, warning: 1, info: 2 };
const SEVERITY_TEXT: Record<Problem['severity'], string> = { error: 'Error', warning: 'Warning', info: 'Note' };

/** Words for problems SocialLens raises itself (no supplier message). */
const UI_PROBLEM_WORDS: Record<string, string> = {
  'session-mismatch': 'The data read belongs to a different account, so it was not shown.',
  'not-found': 'The account could not be found.',
  'analysis-failed': reasonWords('analysis-failed', null),
};

/** Coverage labels that are not collections. */
const WHERE_WORDS: Record<string, string> = { engagement: 'Interaction counts' };
const NSID = /^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z0-9-]+){2,}$/;

const ACTIONS = {
  live: {
    readAgain: 'Read again',
    leave: 'Sign out',
    leaveNote: 'Signing out removes this account’s data from this page. Nothing is deleted from your account.',
  },
  demo: {
    readAgain: 'Read again',
    leave: 'Leave demo',
    leaveNote: 'The demo data is synthetic. Leaving clears it and returns to the start.',
  },
} as const;

export function presentAccounts(reads: readonly ReadModel[]): AccountsViewModel {
  return {
    title: 'Accounts and what was read',
    intro: 'Exactly what SocialLens read for each account, what went wrong, and which servers it contacted.',
    accounts: reads.map(accountView),
  };
}

function accountView(read: ReadModel): AccountsAccountView {
  const listed = read.collectionTotal.value !== null;
  return {
    did: read.did,
    heading: read.subject.handle ?? 'Account without a handle',
    readAtText: `Read ${formatUtcDateTime(read.readAt)}`,
    summaryText: coverageSentence(read),
    collections: {
      help: COLLECTIONS_HELP,
      rows: read.collections.map((c) => {
        const words = countWords(c.count);
        return {
          name: collectionWords(c.nsid).name,
          code: c.nsid,
          statusText: c.count.status === 'complete' && c.count.value !== null ? 'Complete' : words.statusText,
          valueText: words.valueText,
          reasonText: words.reasonText,
        };
      }),
      emptyText: !listed ? LIST_UNREAD : read.collections.length === 0 ? 'There were no records to read.' : null,
    },
    problems: {
      help: PROBLEMS_HELP,
      rows: read.problems
        .map((p, i) => ({ p, i }))
        .sort((a, b) => SEVERITY_ORDER[a.p.severity] - SEVERITY_ORDER[b.p.severity] || a.i - b.i)
        .map(({ p }) => ({
          severityText: SEVERITY_TEXT[p.severity],
          text: p.detail !== '' ? p.detail : (UI_PROBLEM_WORDS[p.code] ?? 'Something went wrong while reading.'),
          where: whereWords(p.where),
          code: p.where,
        })),
      emptyText: read.problems.length === 0 ? 'No problems were reported.' : null,
    },
    servers: {
      help: SERVERS_HELP,
      rows: read.contacted.map((s) => ({ name: SERVER_WORDS[s.role], code: s.origin })),
      emptyText:
        read.contacted.length > 0
          ? null
          : read.origin === 'demo'
            ? 'No servers were contacted: this is synthetic demo data.'
            : 'No servers were recorded for this read.',
    },
    actions: { ...ACTIONS[read.origin] },
  };
}

function whereWords(where: string | null): string | null {
  if (where === null) return null;
  if (where in WHERE_WORDS) return WHERE_WORDS[where]!;
  return NSID.test(where) ? collectionWords(where).name : null;
}

