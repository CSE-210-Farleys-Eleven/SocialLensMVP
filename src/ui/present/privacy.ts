/**
 * Presenter for the "What's public about you" page (spec US-6, task T6a). Pure: reads in scope →
 * view model. Every word on the page comes from here or from words.ts; the React page prints it.
 *
 * One section per account in scope, so one account and several accounts use the same code (US-13.3).
 * Identity cards are never combined across accounts (spec §5.3).
 */
import type { CollectionFacts, ReadModel } from '../ports/read-model';
import { blockCount, BLOCKS_WORDS, hasPublicBlocks } from './derive/blocks';
import { formatUtcDateTime, UNKNOWN_TEXT } from './format';
import type { CountView, FactView, SectionHelp } from './view';
import { APP_NOTES, collectionWords, countNoun, countWords, HANDLE_CHECK_NOTES, UNKNOWN_APP_NAME } from './words';

export interface RecordRowView extends CountView {
  /** The collection NSID (technical; used as a key). */
  id: string;
  name: string;
  code: string;
  /** What anyone can see from this kind of record. */
  meaning: string;
}

export interface RecordGroupView {
  /** App display name, or a plain fallback when the app is not recognised. */
  name: string;
  /** App id (technical). */
  code: string;
  /** Whether SocialLens analyses this app; null when it does. */
  note: string | null;
  rows: RecordRowView[];
}

export interface BlocksCardView {
  heading: string;
  countText: string;
  body: string;
  action: string;
}

export interface PrivacyAccountView {
  did: string;
  /** The handle, or a plain description when there is none. */
  heading: string;
  readAtText: string;
  identity: { help: SectionHelp; facts: FactView[] };
  records: { help: SectionHelp; summary: string; groups: RecordGroupView[] };
  /** Present only when block records exist (US-6.3). */
  blocks: BlocksCardView | null;
}

export interface PrivacyViewModel {
  title: string;
  intro: string;
  accounts: PrivacyAccountView[];
}

const IDENTITY_HELP: SectionHelp = {
  whatThisShows: 'Who you are on the network: details anyone can look up without signing in.',
  info: 'These details come from your account’s public directory entry and your hosting server. Your account ID never changes; your handle can.',
};

const RECORDS_HELP: SectionHelp = {
  whatThisShows: 'Each kind of record in your public repository, and how many there are.',
  info: 'Your repository is the public store of what you do on Bluesky and other apps built on the same network. Anyone can list these records without signing in. SocialLens reads up to a fixed number of each kind.',
};

export function presentPrivacy(reads: readonly ReadModel[]): PrivacyViewModel {
  return {
    title: 'What’s public about you',
    intro: 'What anyone can learn from your public account data, with the evidence for each point.',
    accounts: reads.map(accountView),
  };
}

function accountView(read: ReadModel): PrivacyAccountView {
  const blocks = blockCount(read);
  return {
    did: read.did,
    heading: read.subject.handle ?? 'Account without a handle',
    readAtText: `Read ${formatUtcDateTime(read.readAt)}`,
    identity: { help: IDENTITY_HELP, facts: identityFacts(read) },
    records: { help: RECORDS_HELP, summary: recordsSummary(read), groups: recordGroups(read.collections) },
    blocks: hasPublicBlocks(blocks) ? { ...BLOCKS_WORDS, countText: countNoun(blocks, 'block', 'blocks') } : null,
  };
}

function fact(label: string, value: string, extra: Partial<Omit<FactView, 'label' | 'value'>> = {}): FactView {
  return { label, value, code: null, href: null, note: null, ...extra };
}

function identityFacts(read: ReadModel): FactView[] {
  const s = read.subject;
  // "Past" excludes the current handle: an account that never changed handle has none.
  const past = s.pastHandles?.filter((h) => h.handle !== s.handle) ?? null;
  return [
    fact('Handle', s.handle ?? 'No handle found', { note: s.handle === null ? null : HANDLE_CHECK_NOTES[s.handleCheck] }),
    fact('Account ID', 'Your permanent ID. It stays the same when your handle changes.', { code: read.did }),
    hostingServer(s.pdsOrigin),
    fact('Account created', formatUtcDateTime(s.createdAt)),
    fact(
      'Past handles',
      past === null ? UNKNOWN_TEXT : past.length === 0 ? 'None' : past.map((h) => `${h.handle} (from ${formatUtcDateTime(h.firstSeenAt)})`).join('; '),
    ),
  ];
}

/** Linked only when it is an https origin (US-11.2); anything else is shown as plain text. */
function hostingServer(origin: string | null): FactView {
  if (origin === null) return fact('Hosting server', UNKNOWN_TEXT);
  try {
    const url = new URL(origin);
    if (url.protocol === 'https:') return fact('Hosting server', url.host, { href: url.origin });
  } catch {
    // not a URL: shown as given
  }
  return fact('Hosting server', origin);
}

function recordsSummary(read: ReadModel): string {
  const total = read.collectionTotal;
  if (total.value === null) {
    return 'The list of your records could not be read, so this page cannot say what is public. Try "Read again" on the Accounts page.';
  }
  if (total.value === 0) return 'Your repository has no public records yet.';
  const kinds = `${total.value} kind${total.value === 1 ? '' : 's'}`;
  return total.status === 'partial' ? `Your repository has public records of at least ${kinds}.` : `Your repository has public records of ${kinds}.`;
}

const BLUESKY = 'app.bsky';

function recordGroups(collections: readonly CollectionFacts[]): RecordGroupView[] {
  const byApp = new Map<string, CollectionFacts[]>();
  for (const c of collections) byApp.set(c.appId, [...(byApp.get(c.appId) ?? []), c]);

  return [...byApp.entries()]
    .sort(([a], [b]) => (a === BLUESKY ? -1 : b === BLUESKY ? 1 : a.localeCompare(b)))
    .map(([appId, rows]) => {
      const first = rows[0]!;
      return {
        name: first.appName ?? UNKNOWN_APP_NAME,
        code: appId,
        note: first.analysed === true ? APP_NOTES.analysed : first.analysed === false ? APP_NOTES.notAnalysed : APP_NOTES.unknown,
        rows: rows
          .map((c) => ({ c, words: collectionWords(c.nsid) }))
          .sort((x, y) => x.words.order - y.words.order || x.c.nsid.localeCompare(y.c.nsid))
          .map(({ c, words }) => ({ id: c.nsid, name: words.name, code: c.nsid, meaning: words.meaning, ...countWords(c.count) })),
      };
    });
}
