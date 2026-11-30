import { describe, expect, it } from 'vitest';
import type { SessionSnapshot } from '../ports/commands';
import { createSessionPort, snapshotFromAuth, type AuthIssueInput, type AuthServiceInput, type AuthStateInput } from './auth';

const ALEX = { did: 'did:plc:fixturealex00000000000001', handle: 'alex.fixture.test' };
const WORK = { did: 'did:plc:fixturework00000000000001', handle: 'alex-work.fixture.test' };

/** An AuthState in the shape of auth PR #23 @ 0dc1ab9 (only the fields the UI reads). */
function state(over: Partial<AuthStateInput> = {}): AuthStateInput {
  return { status: 'signed-in', accounts: [ALEX, WORK], activeDid: ALEX.did, issues: [], ...over };
}
const issue = (over: Partial<AuthIssueInput> = {}): AuthIssueInput => ({
  source: 'auth',
  code: 'invalid-handle',
  severity: 'error',
  message: 'That is not a handle.',
  retryable: true,
  ...over,
});

describe('snapshotFromAuth (US-2)', () => {
  it('maps a signed-in state: accounts in sign-in order and the active one', () => {
    expect(snapshotFromAuth(state())).toEqual({ status: 'signed-in', accounts: [ALEX, WORK], activeDid: ALEX.did, problems: [] });
  });

  it('maps signed out', () => {
    expect(snapshotFromAuth(state({ status: 'signed-out', accounts: [], activeDid: null }))).toEqual({
      status: 'signed-out',
      accounts: [],
      activeDid: null,
      problems: [],
    });
  });

  it('US-2.3 an auth issue becomes a problem with the plain-language message', () => {
    expect(snapshotFromAuth(state({ status: 'signed-out', accounts: [], activeDid: null, issues: [issue()] })).problems).toEqual([
      { severity: 'error', code: 'invalid-handle', where: null, detail: 'That is not a handle.', retryable: true },
    ]);
  });

  it('US-2.4 when the browser blocks the storage sign-in needs, live sign-in is unavailable', () => {
    const s = snapshotFromAuth(state({ status: 'signed-out', accounts: [], activeDid: null, issues: [issue({ code: 'storage-unavailable' })] }));
    expect(s.status).toBe('unavailable');
  });

  it('self-only: an active DID that is not a signed-in account is dropped', () => {
    expect(snapshotFromAuth(state({ activeDid: 'did:plc:fixturesomeoneelse0000001' })).activeDid).toBe(ALEX.did);
  });
});

/** A fake auth service with the method shapes of PR #23's AuthService. */
function fakeService(initial: AuthStateInput, opts: { signInIssue?: AuthIssueInput | null; throwOn?: string } = {}) {
  let current = initial;
  const listeners = new Set<(s: AuthStateInput) => void>();
  const calls: string[] = [];
  const maybeThrow = (name: string) => {
    if (opts.throwOn === name) throw new Error(`${name} exploded`);
  };
  const service: AuthServiceInput = {
    async init() {
      calls.push('init');
      maybeThrow('init');
      return current;
    },
    async signIn(handle) {
      calls.push(`signIn:${handle}`);
      maybeThrow('signIn');
      return opts.signInIssue ?? null;
    },
    setActive(did) {
      calls.push(`setActive:${did}`);
      if (current.accounts.some((a) => a.did === did)) current = { ...current, activeDid: did };
      return current;
    },
    async signOut(did) {
      calls.push(`signOut:${did}`);
      const accounts = current.accounts.filter((a) => a.did !== did);
      current = { status: accounts.length ? 'signed-in' : 'signed-out', accounts, activeDid: accounts[0]?.did ?? null, issues: [] };
      return current;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { service, calls, emit: (s: AuthStateInput) => listeners.forEach((l) => l(s)) };
}

describe('createSessionPort: wraps the auth service behind the SessionPort (US-2, US-3)', () => {
  it('US-2.2 start completes sign-in through init and returns the snapshot', async () => {
    const { service, calls } = fakeService(state());
    expect(await createSessionPort(service).start()).toMatchObject({ status: 'signed-in', activeDid: ALEX.did });
    expect(calls).toEqual(['init']);
  });

  it('US-2.3 signIn returns null when navigating to the provider, or the problem', async () => {
    expect(await createSessionPort(fakeService(state(), { signInIssue: null }).service).signIn('alex.fixture.test')).toBeNull();
    expect(await createSessionPort(fakeService(state(), { signInIssue: issue() }).service).signIn('nope')).toMatchObject({ code: 'invalid-handle' });
  });

  it('US-13.1 switchTo makes another signed-in account active', () => {
    const { service, calls } = fakeService(state());
    expect(createSessionPort(service).switchTo(WORK.did).activeDid).toBe(WORK.did);
    expect(calls).toEqual([`setActive:${WORK.did}`]);
  });

  it('US-3.1 signOut removes the account', async () => {
    const s = await createSessionPort(fakeService(state()).service).signOut(ALEX.did);
    expect(s.accounts).toEqual([WORK]);
  });

  it('US-3.2 changes pushed by auth (expiry, sign-out elsewhere) arrive as snapshots', () => {
    const { service, emit } = fakeService(state());
    const seen: SessionSnapshot[] = [];
    const unsubscribe = createSessionPort(service).subscribe((s) => seen.push(s));
    emit(state({ status: 'signed-out', accounts: [], activeDid: null, issues: [issue({ code: 'session-expired', severity: 'warning' })] }));
    unsubscribe();
    emit(state());
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ status: 'signed-out', problems: [{ code: 'session-expired' }] });
  });

  it('never rejects: a service that throws becomes a problem, not a crash', async () => {
    const start = await createSessionPort(fakeService(state(), { throwOn: 'init' }).service).start();
    expect(start).toMatchObject({ status: 'unavailable', problems: [{ code: 'unexpected', detail: '' }] });
    const signIn = await createSessionPort(fakeService(state(), { throwOn: 'signIn' }).service).signIn('x');
    expect(signIn).toMatchObject({ code: 'unexpected' });
  });
});
