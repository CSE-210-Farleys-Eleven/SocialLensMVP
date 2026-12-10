import { describe, expect, it } from 'vitest';
import type { SessionSnapshot } from '../ports/commands';
import type { Problem } from '../ports/read-model';
import type { PageId } from '../state/workspace';
import { findJargon, plainTexts } from './jargon';
import { presentFrame, presentLoading, presentReadEnded, presentStart, type StartInput } from './screens';

const DEMO_IDS = ['complete', 'partial', 'empty', 'two-accounts'];
const signedOut = (problems: Problem[] = []): SessionSnapshot => ({ status: 'signed-out', accounts: [], activeDid: null, problems });
const start = (over: Partial<StartInput> = {}) => presentStart({ session: signedOut(), signInPending: false, demoIds: DEMO_IDS, ...over });
const authProblem = (code: string, detail = ''): Problem => ({ severity: 'error', code, where: null, detail, retryable: true });

describe('Start screen (US-1, US-2, US-14.1)', () => {
  it('US-1.1 US-14.1 says what happens in three steps, what SocialLens promises, and offers sign-in and the demo', () => {
    const s = start();
    expect(s.steps).toEqual([
      'Sign in with your Bluesky handle.',
      'SocialLens reads your public data. It changes nothing and stores nothing.',
      'You see what anyone can learn from it, explained in plain words.',
    ]);
    expect(s.promises).toEqual([
      'Only your own account, after you sign in.',
      'Read-only: SocialLens never posts or changes anything.',
      'Unknown stays unknown: nothing missing is shown as zero.',
    ]);
    expect(s.demo.choices.map((c) => c.id)).toEqual(DEMO_IDS);
    expect(s.demo.text).toBe('No account needed. The demo uses made-up accounts and is clearly marked.');
  });

  it('US-1.2 the only handle field is the sign-in field, labelled as your own handle', () => {
    const s = start();
    expect(s.signIn.fieldLabel).toBe('Your Bluesky handle');
    expect(JSON.stringify(s).match(/fieldLabel/g)).toHaveLength(1);
  });

  it('US-2.1 US-14.5 shows, before you leave, which server sees your handle and that tokens stay in this browser; label and hint are visible text', () => {
    const s = start().signIn;
    expect(s.disclosure).toBe(
      'Your handle is sent to your account’s sign-in server to find you. You sign in there, so SocialLens never sees your password, and its access stays in this browser.',
    );
    expect(s.hint).toBe('The name after @ on Bluesky, for example alex.bsky.social.');
    expect([s.buttonLabel, s.disabled]).toEqual(['Sign in with Bluesky', false]);
  });

  it('US-2.1 while the provider page opens, the button says so and cannot be pressed twice', () => {
    expect(start({ signInPending: true }).signIn).toMatchObject({ buttonLabel: 'Opening your sign-in page…', disabled: true });
  });

  it('US-2.3 a failed sign-in shows the supplier’s plain reason and what to do next', () => {
    const s = start({ session: signedOut([authProblem('invalid-handle', 'That is not a handle.')]) }).signIn;
    expect(s.problemText).toBe('That is not a handle. Check the spelling, for example alex.bsky.social.');
  });

  it('US-2.3 a problem without a supplier message is worded from its code', () => {
    expect(start({ session: signedOut([authProblem('cancelled')]) }).signIn.problemText).toBe(
      'Sign-in was cancelled. You can try again whenever you like.',
    );
    expect(start({ session: signedOut([authProblem('network')]) }).signIn.problemText).toBe(
      'The sign-in server could not be reached. Check your connection and try again.',
    );
    expect(start({ session: signedOut([authProblem('something-new')]) }).signIn.problemText).toBe('Sign-in did not work. Try again.');
  });

  it('US-3.2 an expired session asks you to sign in again', () => {
    expect(start({ session: signedOut([authProblem('session-expired', 'Your session ended.')]) }).signIn.problemText).toBe(
      'Your session ended. Sign in again to continue.',
    );
  });

  it('US-2.4 when live sign-in is unavailable, it says so, disables sign-in, and still offers the demo', () => {
    const s = start({ session: { status: 'unavailable', problems: [] } });
    expect(s.signIn).toMatchObject({
      disabled: true,
      unavailableText: 'Live sign-in is not available in this browser. The demo still works.',
    });
    expect(s.demo.choices).toHaveLength(4);
  });

  it('labels each demo choice in plain words', () => {
    expect(start().demo.choices.map((c) => c.label)).toEqual(['A fully read account', 'A partly read account', 'An empty account', 'Two accounts']);
  });
});

describe('Loading screen (US-4.1)', () => {
  it('US-4.1 names the current step in words, with "Step k of n", and offers Cancel', () => {
    expect(presentLoading({ step: { id: 'reading', index: 2, total: 4 } })).toEqual({
      title: 'Reading your public data',
      stepText: 'Reading your records',
      progressText: 'Step 2 of 4',
      cancelLabel: 'Cancel',
      note: 'You can cancel at any time. Nothing is kept from a cancelled read.',
    });
  });

  it('US-4.1 every step has a name', () => {
    const names = (['accounts', 'reading', 'organising', 'calculating'] as const).map((id, i) => presentLoading({ step: { id, index: i + 1, total: 4 } }).stepText);
    expect(names).toEqual(['Finding your apps', 'Reading your records', 'Organising posts', 'Calculating']);
  });

  it('before the first step, it says it is starting, without a step count', () => {
    expect(presentLoading({ step: null })).toMatchObject({ stepText: 'Starting…', progressText: null });
  });
});

describe('Read ended screens (US-4.2, US-4.3)', () => {
  it('US-4.2 cancelled: says nothing was kept and offers Read again', () => {
    expect(presentReadEnded({ status: 'cancelled' })).toEqual({
      title: 'Read cancelled',
      text: 'Read cancelled. Nothing was kept.',
      problemText: null,
      retryLabel: 'Read again',
    });
  });

  it('US-4.3 failed: says what failed, that nothing was kept, and offers Try again', () => {
    const p = authProblem('network', 'The hosting server did not answer.');
    expect(presentReadEnded({ status: 'failed', problem: p })).toEqual({
      title: 'The read did not finish',
      text: 'Nothing was kept from this attempt.',
      problemText: 'The hosting server did not answer.',
      retryLabel: 'Try again',
    });
  });

  it('US-4.3 a failure SocialLens raised itself is worded from its code', () => {
    expect(presentReadEnded({ status: 'failed', problem: authProblem('session-mismatch') }).problemText).toBe(
      'The data read belongs to a different account, so it was not shown.',
    );
  });
});

describe('Frame (US-10.1, US-13, US-11.3)', () => {
  const accounts = [
    { did: 'did:plc:fixturea', handle: 'alex.fixture.test' },
    { did: 'did:plc:fixtureb', handle: 'alex-work.fixture.test' },
  ];

  it('US-10.1 demo mode shows the synthetic-demo banner, which cannot be dismissed', () => {
    expect(presentFrame({ mode: 'demo', accounts, activeDid: accounts[0]!.did }).banner).toEqual({
      tone: 'synthetic',
      badge: 'SYNTHETIC DEMO',
      text: 'Everything on this page is made-up demo data. No real account was read.',
      dismissible: false,
    });
  });

  it('live mode says only the signed-in account is read', () => {
    expect(presentFrame({ mode: 'live', accounts, activeDid: accounts[0]!.did }).banner).toMatchObject({
      tone: 'info',
      badge: 'YOUR ACCOUNT',
      text: 'Only your signed-in account is read. SocialLens changes nothing and stores nothing.',
    });
  });

  it('navigation is a plain list of the five pages, ids matching the state’s pages', () => {
    const nav = presentFrame({ mode: 'demo', accounts, activeDid: null }).nav;
    const ids: PageId[] = nav.map((n) => n.id);
    expect(ids).toEqual(['overview', 'privacy', 'activity', 'engagement', 'accounts']);
    expect(nav.map((n) => n.title)).toEqual(['Overview', 'What’s public', 'Activity', 'Engagement', 'Accounts']);
  });

  it('US-13.2 the account switcher lists every account by handle and marks the active one', () => {
    expect(presentFrame({ mode: 'live', accounts, activeDid: accounts[1]!.did }).switcher).toEqual({
      label: 'Account',
      options: [
        { did: 'did:plc:fixturea', label: 'alex.fixture.test', selected: false },
        { did: 'did:plc:fixtureb', label: 'alex-work.fixture.test', selected: true },
      ],
    });
  });

  it('US-11.3 the footer says times are UTC', () => {
    expect(presentFrame({ mode: 'live', accounts, activeDid: null }).footer).toContain('Times are UTC.');
  });
});

describe('screens: page-wide rules', () => {
  const all = () => [
    start(),
    start({ session: signedOut([authProblem('invalid-handle', 'x')]) }),
    presentLoading({ step: { id: 'calculating', index: 4, total: 4 } }),
    presentReadEnded({ status: 'cancelled' }),
    presentFrame({ mode: 'demo', accounts: [{ did: 'did:plc:fixturea', handle: 'a.fixture.test' }], activeDid: 'did:plc:fixturea' }),
  ];

  it('US-14.3 no jargon in plain text; US-6.6 no score words', () => {
    for (const vm of all()) {
      expect(findJargon(plainTexts(vm))).toEqual([]);
      expect(JSON.stringify(vm)).not.toMatch(/\b(score|grade|rating|risk)/i);
    }
  });

  it('every view model is plain JSON', () => {
    for (const vm of all()) expect(JSON.parse(JSON.stringify(vm))).toEqual(vm);
  });
});

describe('presentStart: while the session is still starting', () => {
  // On a normal load this lasts milliseconds; when coming back from the sign-in server it lasts
  // until the sign-in is completed, and must not claim sign-in is unavailable or invite a second one.
  const starting = presentStart({ session: { status: 'starting', problems: [] }, signInPending: false, demoIds: [] }).signIn;

  it('holds the form and says what is happening', () => {
    expect(starting.disabled).toBe(true);
    expect(starting.buttonLabel).toBe('Checking your sign-in…');
  });

  it('does not say sign-in is unavailable', () => {
    expect(starting.unavailableText).toBeNull();
    expect(starting.problemText).toBeNull();
  });
});

describe('presentFrame: the way out', () => {
  const accounts = [{ did: 'did:plc:fixturea', handle: 'a.fixture.test' }];

  it('a live account offers Sign out; a demo offers Leave demo', () => {
    expect(presentFrame({ mode: 'live', accounts, activeDid: accounts[0]!.did }).leave).toEqual({ label: 'Sign out' });
    expect(presentFrame({ mode: 'demo', accounts, activeDid: accounts[0]!.did }).leave).toEqual({ label: 'Leave demo' });
  });
});
