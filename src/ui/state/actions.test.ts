import { describe, expect, it } from 'vitest';
import type { SessionSnapshot } from '../ports/commands';
import type { Problem, ReadModel } from '../ports/read-model';
import { SAMPLE_READS } from '../samples/read-models';
import { createWorkspaceActions } from './actions';
import { fakeLoader, fakeSession, flush, signedIn, signedOut } from './fakes';
import { activeRead, createWorkspaceStore } from './workspace';

const [A, B] = SAMPLE_READS.find((s) => s.id === 'two-accounts')!.reads as [ReadModel, ReadModel];
const COMPLETE = SAMPLE_READS.find((s) => s.id === 'complete')!.reads[0]!;
const alex = { did: A.did, handle: A.subject.handle! };
const work = { did: B.did, handle: B.subject.handle! };
const demoAccounts = (id: string) => SAMPLE_READS.find((s) => s.id === id)!.reads.map((r) => ({ did: r.did, handle: r.subject.handle! }));

function setup(initial: SessionSnapshot, signInResult: Problem | null = null) {
  const store = createWorkspaceStore();
  const session = fakeSession(initial, signInResult);
  const live = fakeLoader();
  const demo = fakeLoader();
  const actions = createWorkspaceActions({ store, session, loader: live, demo: { accounts: demoAccounts, loader: demo } });
  return { store, session, live, demo, actions, state: () => store.getState() };
}

describe('workspace actions: session (T5b)', () => {
  it('starts on the Start screen when signed out, with no read', async () => {
    const { actions, live, state } = setup(signedOut());
    await actions.start();
    expect(state()).toMatchObject({ mode: 'live', session: { status: 'signed-out' }, accounts: [], activeDid: null });
    expect(live.reads).toHaveLength(0);
  });

  it('US-2.2 coming back from the provider signed in starts the read without another click', async () => {
    const { actions, live, state } = setup(signedIn([alex]));
    await actions.start();
    expect(state()).toMatchObject({ session: { status: 'signed-in' }, activeDid: alex.did });
    expect(live.reads.map((r) => r.did)).toEqual([alex.did]);
    expect(state().reads[alex.did]).toMatchObject({ status: 'loading' });
  });

  it('US-2.1 signing in marks the attempt pending while the provider page opens', async () => {
    const { actions, session, state } = setup(signedOut(), null);
    await actions.start();
    await actions.signIn('alex.fixture.test');
    expect(session.calls).toContain('signIn:alex.fixture.test');
    expect(state().signInPending).toBe(true);
  });

  it('US-2.3 a failed sign-in shows the problem and allows another try', async () => {
    const problem: Problem = { severity: 'error', code: 'invalid-handle', where: null, detail: 'That is not a handle.', retryable: true };
    const { actions, state } = setup(signedOut(), problem);
    await actions.start();
    await actions.signIn('not a handle');
    expect(state().signInPending).toBe(false);
    expect(state().session.problems).toEqual([problem]);
  });

  it('US-2.4 when live sign-in is unavailable, the state says so and the demo still works', async () => {
    const { actions, demo, state } = setup({ status: 'unavailable', accounts: [], activeDid: null, problems: [] });
    await actions.start();
    expect(state().session.status).toBe('unavailable');
    actions.enterDemo('complete');
    expect(state()).toMatchObject({ mode: 'demo', activeDid: COMPLETE.did });
    expect(demo.reads.map((r) => r.did)).toEqual([COMPLETE.did]);
  });

  it('US-3.1 signing out removes that account and everything read about it', async () => {
    const { actions, live, state } = setup(signedIn([alex, work]));
    await actions.start();
    live.last(alex.did).finish({ kind: 'done', model: A });
    await flush();
    await actions.signOut(alex.did);
    expect(state().accounts.map((a) => a.did)).toEqual([work.did]);
    expect(state().reads[alex.did]).toBeUndefined();
    expect(state().activeDid).toBe(work.did);
  });

  it('US-3.2 a session that expires elsewhere removes that account and its data at once', async () => {
    const { actions, session, live, state } = setup(signedIn([alex]));
    await actions.start();
    live.last(alex.did).finish({ kind: 'done', model: A });
    await flush();
    session.emit(signedOut([{ severity: 'warning', code: 'session-expired', where: null, detail: 'Signed out.', retryable: true }]));
    expect(state()).toMatchObject({ accounts: [], activeDid: null });
    expect(state().reads).toEqual({}); // toMatchObject would accept any object here
    expect(state().session.problems.map((p) => p.code)).toEqual(['session-expired']);
  });
});

describe('workspace actions: several accounts (T5b)', () => {
  it('US-13.1 switching to an account that has not been read starts its own read; the first read is untouched', async () => {
    const { actions, live, state } = setup(signedIn([alex, work]));
    await actions.start();
    live.last(alex.did).finish({ kind: 'done', model: A });
    await flush();
    actions.switchTo(work.did);
    expect(live.reads.map((r) => r.did)).toEqual([alex.did, work.did]);
    expect(state().reads[alex.did]).toEqual({ status: 'done', model: A });
  });

  it('US-13.1 switching back to an account already read does not read it again', async () => {
    const { actions, live } = setup(signedIn([alex, work]));
    await actions.start();
    actions.switchTo(work.did);
    actions.switchTo(alex.did);
    expect(live.reads.map((r) => r.did)).toEqual([alex.did, work.did]);
  });

  it('US-13.2 after switching, the active read is the new account\'s own (loading), never the previous account\'s data', async () => {
    const { actions, live, state } = setup(signedIn([alex, work]));
    await actions.start();
    live.last(alex.did).finish({ kind: 'done', model: A });
    await flush();
    actions.switchTo(work.did);
    expect(state().activeDid).toBe(work.did);
    expect(activeRead(state())).toMatchObject({ status: 'loading' });
    live.last(work.did).finish({ kind: 'done', model: B });
    await flush();
    expect(activeRead(state())).toEqual({ status: 'done', model: B });
  });

  it('Read again re-reads the account and Cancel stops it (US-9.2, US-4.2)', async () => {
    const { actions, live, state } = setup(signedIn([alex]));
    await actions.start();
    live.last(alex.did).finish({ kind: 'done', model: A });
    await flush();
    actions.readAgain(alex.did);
    expect(live.reads).toHaveLength(2);
    actions.cancel(alex.did);
    expect(state().reads[alex.did]).toEqual({ status: 'cancelled' });
  });
});

describe('workspace actions: demo, page and scope (T5b)', () => {
  it('US-10.1 entering a demo scenario uses the demo loader for its accounts, never the live one', async () => {
    const { actions, live, demo, state } = setup(signedOut());
    await actions.start();
    actions.enterDemo('two-accounts');
    expect(state()).toMatchObject({ mode: 'demo', demo: 'two-accounts', accounts: demoAccounts('two-accounts'), activeDid: A.did });
    expect(demo.reads.map((r) => r.did)).toEqual([A.did]);
    expect(live.reads).toHaveLength(0);
    actions.switchTo(B.did);
    expect(demo.reads.map((r) => r.did)).toEqual([A.did, B.did]);
  });

  it('US-10.1 leaving the demo returns to the start state with no demo data kept', async () => {
    const { actions, demo, state } = setup(signedOut());
    await actions.start();
    actions.enterDemo('complete');
    demo.last(COMPLETE.did).finish({ kind: 'done', model: COMPLETE });
    await flush();
    actions.leaveDemo();
    expect(state()).toMatchObject({ mode: 'live', demo: null, accounts: [], activeDid: null, page: 'overview', scope: 'active' });
    expect(state().reads).toEqual({}); // toMatchObject would accept any object here
  });

  it('a session change while in the demo is remembered but does not mix live accounts into the demo', async () => {
    const { actions, session, live, state } = setup(signedOut());
    await actions.start();
    actions.enterDemo('complete');
    session.emit(signedIn([alex]));
    expect(state().accounts.map((a) => a.did)).toEqual([COMPLETE.did]);
    expect(live.reads).toHaveLength(0);
    actions.leaveDemo();
    expect(state()).toMatchObject({ mode: 'live', activeDid: alex.did });
    expect(live.reads.map((r) => r.did)).toEqual([alex.did]);
  });

  it('selects the page and the scope', async () => {
    const { actions, state } = setup(signedIn([alex, work]));
    await actions.start();
    actions.selectPage('privacy');
    actions.selectScope('all');
    expect(state()).toMatchObject({ page: 'privacy', scope: 'all' });
  });

  it('switching accounts keeps the page; leaving the demo resets it', async () => {
    const { actions, state } = setup(signedOut());
    await actions.start();
    actions.enterDemo('two-accounts');
    actions.selectPage('activity');
    actions.switchTo(B.did);
    expect(state().page).toBe('activity');
    actions.leaveDemo();
    expect(state().page).toBe('overview');
  });

  it('state stays plain JSON through a whole session', async () => {
    const { actions, live, state } = setup(signedIn([alex, work]));
    await actions.start();
    live.last(alex.did).step({ id: 'reading', index: 2, total: 4 });
    actions.selectScope('all');
    expect(JSON.parse(JSON.stringify(state()))).toEqual(state());
  });
});

/** A session whose start/signIn/signOut resolve only when the test says so. */
function slowSession(initial: SessionSnapshot, signInResult: Problem | null = null) {
  const inner = fakeSession(initial, signInResult);
  const pending: (() => void)[] = [];
  let subscribed = 0;
  const later = <T>(value: () => Promise<T>) =>
    new Promise<T>((resolve) => pending.push(() => void value().then(resolve)));
  const session = {
    ...inner,
    start: () => later(() => inner.start()),
    signIn: (h: string) => later(() => inner.signIn(h)),
    signOut: (d: string) => later(() => inner.signOut(d)),
    subscribe: (l: (s: SessionSnapshot) => void) => {
      subscribed += 1;
      return inner.subscribe(l);
    },
  };
  return {
    session,
    inner,
    subscribed: () => subscribed,
    /** Resolve every call made so far, in order. */
    async release() {
      for (const p of pending.splice(0)) p();
      await flush();
    },
  };
}

function slowSetup(initial: SessionSnapshot, signInResult: Problem | null = null) {
  const store = createWorkspaceStore();
  const slow = slowSession(initial, signInResult);
  const live = fakeLoader();
  const demo = fakeLoader();
  const actions = createWorkspaceActions({ store, session: slow.session, loader: live, demo: { accounts: demoAccounts, loader: demo } });
  return { store, slow, live, actions, state: () => store.getState() };
}

describe('workspace actions: dispose while a session call is pending (PR #22 review, Dec 9)', () => {
  it('start() that resolves after dispose() changes nothing, subscribes to nothing and reads nothing', async () => {
    const { actions, slow, live, state } = slowSetup(signedIn([alex]));
    const before = state();
    const started = actions.start();
    actions.dispose();
    await slow.release();
    await started;
    expect(state()).toBe(before);
    expect(slow.subscribed()).toBe(0);
    expect(live.reads).toHaveLength(0);
    slow.inner.emit(signedIn([alex, work])); // a later session change must not reach the store either
    expect(state()).toBe(before);
  });

  it('signOut() that resolves after dispose() changes nothing and starts no read', async () => {
    const { actions, slow, live, state } = slowSetup(signedIn([alex, work]));
    const started = actions.start();
    await slow.release();
    await started;
    live.last(alex.did).finish({ kind: 'done', model: A });
    await flush();
    const readsBefore = live.reads.length;
    const before = state();
    const out = actions.signOut(alex.did);
    actions.dispose();
    await slow.release();
    await out;
    expect(state()).toBe(before);
    expect(live.reads).toHaveLength(readsBefore);
  });

  it('a failed signIn() that resolves after dispose() is not shown', async () => {
    const problem: Problem = { severity: 'error', code: 'invalid-handle', where: null, detail: 'x', retryable: true };
    const { actions, slow, state } = slowSetup(signedOut(), problem);
    const started = actions.start();
    await slow.release();
    await started;
    const attempt = actions.signIn('alex.fixture.test');
    actions.dispose();
    await slow.release();
    await attempt;
    expect(state().session.problems).toEqual([]);
  });

  it('start -> dispose -> start (a remount) works: one subscription, one read, later changes still arrive', async () => {
    const { actions, slow, live, state } = slowSetup(signedIn([alex]));
    const first = actions.start();
    actions.dispose();
    const second = actions.start();
    await slow.release();
    await Promise.all([first, second]);
    expect(slow.subscribed()).toBe(1);
    expect(live.reads.map((r) => r.did)).toEqual([alex.did]);
    expect(state()).toMatchObject({ session: { status: 'signed-in' }, activeDid: alex.did });
    slow.inner.emit(signedIn([alex, work]));
    expect(state().accounts.map((a) => a.did)).toEqual([alex.did, work.did]);
  });

  it('no read starts through any action after dispose()', async () => {
    const { actions, live } = setup(signedIn([alex]));
    await actions.start();
    const n = live.reads.length;
    actions.dispose();
    actions.readAgain(alex.did);
    actions.enterDemo('complete');
    expect(live.reads).toHaveLength(n);
  });
});

describe('workspace actions: reads of an outgoing demo scenario (PR #22 review, Dec 9)', () => {
  /** Two scenarios that share both accounts, as a renderer's scenario picker can produce. */
  function sharedSetup() {
    const store = createWorkspaceStore();
    const live = fakeLoader();
    const demo = fakeLoader({ racy: true }); // ignores aborts unless the controller acts, so the test is not vacuous
    const accounts = (id: string) => (id === 'first' ? [alex, work] : id === 'second' ? [alex, work] : []);
    const actions = createWorkspaceActions({ store, session: fakeSession(signedOut()), loader: live, demo: { accounts, loader: demo } });
    return { store, demo, actions, state: () => store.getState() };
  }

  it('switching scenario aborts a still-running read of a shared account that is not on screen', async () => {
    const { actions, demo, state } = sharedSetup();
    await actions.start();
    actions.enterDemo('first');
    actions.switchTo(work.did); // starts work's read; alex's is still running too
    actions.switchTo(alex.did);
    const oldWork = demo.last(work.did);
    expect(oldWork.signal.aborted).toBe(false);
    actions.enterDemo('second');
    expect(oldWork.signal.aborted).toBe(true);
    // the new scenario's read is live and nothing shows "cancelled"
    expect(demo.last(alex.did).signal.aborted).toBe(false);
    expect(state().reads).toEqual({ [alex.did]: { status: 'loading', requestId: expect.any(Number), step: null } });
  });

  it('re-entering the same scenario also stops its old reads', async () => {
    const { actions, demo } = sharedSetup();
    await actions.start();
    actions.enterDemo('first');
    actions.switchTo(work.did);
    const oldWork = demo.last(work.did);
    actions.enterDemo('first');
    expect(oldWork.signal.aborted).toBe(true);
  });

  it('a late result from the outgoing scenario never reaches the new one', async () => {
    const { actions, demo, state } = sharedSetup();
    await actions.start();
    actions.enterDemo('first');
    actions.switchTo(work.did);
    const oldWork = demo.last(work.did);
    actions.enterDemo('second');
    oldWork.finish({ kind: 'done', model: B }); // racy loader: the result arrives anyway
    await flush();
    expect(state().reads[work.did]).toBeUndefined();
  });

  it('leaving the demo aborts every running demo read', async () => {
    const { actions, demo } = sharedSetup();
    await actions.start();
    actions.enterDemo('first');
    actions.switchTo(work.did);
    actions.leaveDemo();
    expect(demo.reads.every((r) => r.signal.aborted)).toBe(true);
  });
});

describe('workspace actions: a restart never lets an old read overwrite a new one (PR #22 review, changes requested)', () => {
  /** A live loader that ignores aborts, so an old read can still deliver a result after dispose(). */
  function restartSetup() {
    const store = createWorkspaceStore();
    const live = fakeLoader({ racy: true });
    const demo = fakeLoader();
    const actions = createWorkspaceActions({ store, session: fakeSession(signedIn([alex])), loader: live, demo: { accounts: demoAccounts, loader: demo } });
    return { store, live, actions, state: () => store.getState() };
  }
  const STALE: ReadModel = { ...A, readAt: '2000-01-01T00:00:00.000Z' };

  it("ex188's reproduction: the old result arrives after the new read started; the new read stays loading until its own result", async () => {
    const { actions, live, state } = restartSetup();
    await actions.start();
    const old = live.last(alex.did);
    actions.dispose();
    await actions.start();
    actions.readAgain(alex.did);
    const fresh = live.last(alex.did);
    expect(fresh).not.toBe(old);

    old.step({ id: 'reading', index: 2, total: 4 });
    old.finish({ kind: 'done', model: STALE });
    await flush();
    expect(state().reads[alex.did]).toMatchObject({ status: 'loading', step: null });

    fresh.finish({ kind: 'done', model: A });
    await flush();
    expect(state().reads[alex.did]).toEqual({ status: 'done', model: A });
  });

  it('request ids stay unique across a restart', async () => {
    const { actions, state } = restartSetup();
    await actions.start();
    const first = state().reads[alex.did];
    actions.dispose();
    await actions.start();
    actions.readAgain(alex.did);
    const second = state().reads[alex.did];
    expect(first?.status === 'loading' && second?.status === 'loading' && first.requestId !== second.requestId).toBe(true);
  });

  it('after a restart, the active account that was mid-read is read again instead of loading forever', async () => {
    const { actions, live, state } = restartSetup();
    await actions.start();
    const old = live.last(alex.did);
    actions.dispose();
    await actions.start();
    const resumed = live.last(alex.did);
    expect(resumed).not.toBe(old);
    resumed.finish({ kind: 'done', model: A });
    await flush();
    expect(state().reads[alex.did]).toEqual({ status: 'done', model: A });
  });
});
