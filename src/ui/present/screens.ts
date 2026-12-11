/**
 * Words for the screens around the pages (task T10a): Start, Loading, Read cancelled/failed, and the
 * frame (banner, navigation, account switcher, footer). Pure; inputs are plain values from the ports,
 * not ui-state, so ui-present depends only on ui-ports (spec §5.1).
 */
import type { LoadStep, SessionSnapshot } from '../ports/commands';
import type { Problem } from '../ports/read-model';
import type { PageLinkTarget } from './view';
import { readProblemText } from './words';

// ---------------------------------------------------------------------------
// Start (US-1, US-2, US-14.1)
// ---------------------------------------------------------------------------

export interface StartInput {
  /** 'starting': the session port has not answered yet (page load, or finishing a sign-in). */
  session: { status: SessionSnapshot['status'] | 'starting'; problems: SessionSnapshot['problems'] };
  /** True from pressing Sign in until the provider page opens or sign-in fails. */
  signInPending: boolean;
  /** Demo scenario ids, in display order. */
  demoIds: readonly string[];
}

export interface StartViewModel {
  title: string;
  strapline: string;
  steps: string[];
  promises: string[];
  signIn: {
    fieldLabel: string;
    placeholder: string;
    hint: string;
    disclosure: string;
    buttonLabel: string;
    disabled: boolean;
    /** Why the last sign-in did not work, and what to do next (US-2.3). */
    problemText: string | null;
    /** Set when live sign-in cannot work in this browser (US-2.4). */
    unavailableText: string | null;
  };
  demo: { heading: string; text: string; choices: { id: string; label: string }[] };
}

const AUTH_WORDS: Record<string, { what: string; next: string }> = {
  'invalid-handle': { what: 'That is not a Bluesky handle.', next: 'Check the spelling, for example alex.bsky.social.' },
  'resolution-failed': { what: 'SocialLens could not find that account.', next: 'Check the handle and try again.' },
  cancelled: { what: 'Sign-in was cancelled.', next: 'You can try again whenever you like.' },
  'callback-failed': { what: 'Sign-in could not be completed.', next: 'Try again.' },
  'session-expired': { what: 'Your session ended.', next: 'Sign in again to continue.' },
  'session-revoked': { what: 'You were signed out.', next: 'Sign in again to continue.' },
  'storage-unavailable': { what: 'This browser blocks the storage that sign-in needs.', next: 'The demo still works.' },
  network: { what: 'The sign-in server could not be reached.', next: 'Check your connection and try again.' },
  timeout: { what: 'The sign-in server took too long to answer.', next: 'Check your connection and try again.' },
};
const AUTH_FALLBACK = { what: 'Sign-in did not work.', next: 'Try again.' };

/** The supplier's plain message when there is one, else words for the code; always with a next step. */
function signInProblemText(p: Problem): string {
  const words = AUTH_WORDS[p.code] ?? AUTH_FALLBACK;
  return `${p.detail !== '' ? p.detail : words.what} ${words.next}`;
}

const DEMO_LABELS: Record<string, string> = {
  complete: 'A fully read account',
  partial: 'A partly read account',
  empty: 'An empty account',
  'two-accounts': 'Two accounts',
  investigation: 'Investigate Harbor Signal',
};

export function presentStart(input: StartInput): StartViewModel {
  const unavailable = input.session.status === 'unavailable';
  const starting = input.session.status === 'starting';
  const problem = input.session.problems[0] ?? null;
  return {
    title: 'SocialLens',
    strapline: 'See what your public Bluesky data says about you.',
    steps: [
      'Sign in with your Bluesky handle.',
      'SocialLens reads your public data. It changes nothing and stores nothing.',
      'You see what anyone can learn from it, explained in plain words.',
    ],
    promises: [
      'Only your own account, after you sign in.',
      'Read-only: SocialLens never posts or changes anything.',
      'Unknown stays unknown: nothing missing is shown as zero.',
    ],
    signIn: {
      fieldLabel: 'Your Bluesky handle',
      placeholder: 'alex.bsky.social',
      hint: 'The name after @ on Bluesky, for example alex.bsky.social.',
      disclosure:
        'Your handle is sent to your account’s sign-in server to find you. You sign in there, so SocialLens never sees your password, and its access stays in this browser.',
      buttonLabel: starting ? 'Checking your sign-in…' : input.signInPending ? 'Opening your sign-in page…' : 'Sign in with Bluesky',
      disabled: input.signInPending || unavailable || starting,
      problemText: problem && !input.signInPending && !starting ? signInProblemText(problem) : null,
      unavailableText: unavailable ? 'Live sign-in is not available in this browser. The demo still works.' : null,
    },
    demo: {
      heading: 'Or try it without an account',
      text: 'No account needed. The demo uses made-up accounts and is clearly marked.',
      choices: input.demoIds.map((id) => ({ id, label: DEMO_LABELS[id] ?? 'A demo account' })),
    },
  };
}

// ---------------------------------------------------------------------------
// Loading (US-4.1)
// ---------------------------------------------------------------------------

export interface LoadingViewModel {
  title: string;
  stepText: string;
  /** "Step 2 of 4", or null before the first step. */
  progressText: string | null;
  cancelLabel: string;
  note: string;
}

const STEP_WORDS: Record<LoadStep['id'], string> = {
  accounts: 'Finding your apps',
  reading: 'Reading your records',
  organising: 'Organising posts',
  calculating: 'Calculating',
};

export function presentLoading(input: { step: LoadStep | null }): LoadingViewModel {
  return {
    title: 'Reading your public data',
    stepText: input.step ? STEP_WORDS[input.step.id] : 'Starting…',
    progressText: input.step ? `Step ${input.step.index} of ${input.step.total}` : null,
    cancelLabel: 'Cancel',
    note: 'You can cancel at any time. Nothing is kept from a cancelled read.',
  };
}

// ---------------------------------------------------------------------------
// Read cancelled / failed (US-4.2, US-4.3)
// ---------------------------------------------------------------------------

export interface ReadEndedViewModel {
  title: string;
  text: string;
  problemText: string | null;
  retryLabel: string;
}

export function presentReadEnded(input: { status: 'cancelled' } | { status: 'failed'; problem: Problem }): ReadEndedViewModel {
  if (input.status === 'cancelled') {
    return { title: 'Read cancelled', text: 'Read cancelled. Nothing was kept.', problemText: null, retryLabel: 'Read again' };
  }
  return {
    title: 'The read did not finish',
    text: 'Nothing was kept from this attempt.',
    problemText: readProblemText(input.problem),
    retryLabel: 'Try again',
  };
}

// ---------------------------------------------------------------------------
// Frame (US-10.1, US-13.2, US-11.3)
// ---------------------------------------------------------------------------

export interface FrameViewModel {
  appName: string;
  skipLinkLabel: string;
  banner: { tone: 'synthetic' | 'info'; badge: string; text: string; dismissible: false };
  /** A plain list (spec §5.2 rule 4); ids are the state's page ids. */
  nav: { id: PageLinkTarget; title: string }[];
  /** Each account by handle; exactly one is `selected` when an account is active. */
  switcher: { label: string; options: { did: string; label: string; selected: boolean }[] };
  /** The way out of this workspace: signing out of the account shown, or leaving the demo. */
  leave: { label: string };
  footer: string[];
}

const NAV: FrameViewModel['nav'] = [
  { id: 'overview', title: 'Overview' },
  { id: 'privacy', title: 'What’s public' },
  { id: 'activity', title: 'Activity' },
  { id: 'engagement', title: 'Engagement' },
  { id: 'accounts', title: 'Accounts' },
];

export function presentFrame(input: { mode: 'live' | 'demo'; accounts: { did: string; handle: string }[]; activeDid: string | null }): FrameViewModel {
  return {
    appName: 'SocialLens',
    skipLinkLabel: 'Skip to content',
    banner:
      input.mode === 'demo'
        ? { tone: 'synthetic', badge: 'SYNTHETIC DEMO', text: 'Everything on this page is made-up demo data. No real account was read.', dismissible: false }
        : { tone: 'info', badge: 'YOUR ACCOUNT', text: 'Only your signed-in account is read. SocialLens changes nothing and stores nothing.', dismissible: false },
    nav: NAV.map((n) => ({ ...n })),
    switcher: {
      label: 'Account',
      options: input.accounts.map((a) => ({ did: a.did, label: a.handle, selected: a.did === input.activeDid })),
    },
    leave: { label: input.mode === 'demo' ? 'Leave demo' : 'Sign out' },
    footer: ['Counts are observations, not judgements.', 'Times are UTC.'],
  };
}
