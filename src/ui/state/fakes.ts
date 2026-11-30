/**
 * Test doubles for ui-state (test-only).
 * - fakeLoader: a LoaderPort whose reads the test finishes by hand, so no timers are needed. It
 *   honours the LoaderPort contract: aborting the signal resolves the read with `{ kind: 'cancelled' }`.
 * - fakeSession: a SessionPort whose snapshot the test controls, including changes pushed from
 *   outside (expiry, sign-out in another tab).
 */
import type { LoaderPort, LoadOutcome, LoadStep, SessionPort, SessionSnapshot } from '../ports/commands';
import type { Problem } from '../ports/read-model';

export interface FakeSession extends SessionPort {
  /** Calls made, in order, e.g. ['start', 'signIn:alex.fixture.test', 'switchTo:did:…']. */
  readonly calls: string[];
  /** Push a change from outside, as auth would on expiry or revocation. */
  emit(snapshot: SessionSnapshot): void;
}

export function signedOut(problems: Problem[] = []): SessionSnapshot {
  return { status: 'signed-out', accounts: [], activeDid: null, problems };
}

export function signedIn(accounts: { did: string; handle: string }[], activeDid = accounts[0]?.did ?? null): SessionSnapshot {
  return { status: 'signed-in', accounts, activeDid, problems: [] };
}

/**
 * `initial` is what start() returns. `signInResult` is what signIn() resolves with (null means
 * "navigating to the provider"). signOut() and switchTo() update the snapshot the way auth does.
 */
export function fakeSession(initial: SessionSnapshot, signInResult: Problem | null = null): FakeSession {
  let snapshot = initial;
  const listeners = new Set<(s: SessionSnapshot) => void>();
  const calls: string[] = [];
  const set = (next: SessionSnapshot) => {
    snapshot = next;
    for (const l of [...listeners]) l(next);
    return next;
  };
  return {
    calls,
    emit: (next) => void set(next),
    async start() {
      calls.push('start');
      return snapshot;
    },
    async signIn(handle) {
      calls.push(`signIn:${handle}`);
      return signInResult;
    },
    switchTo(did) {
      calls.push(`switchTo:${did}`);
      if (!snapshot.accounts.some((a) => a.did === did)) return snapshot;
      return set({ ...snapshot, activeDid: did, problems: [] });
    },
    async signOut(did) {
      calls.push(`signOut:${did}`);
      const accounts = snapshot.accounts.filter((a) => a.did !== did);
      return set(
        accounts.length === 0
          ? signedOut()
          : { ...snapshot, accounts, activeDid: snapshot.activeDid === did ? accounts[0]!.did : snapshot.activeDid, problems: [] },
      );
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export interface FakeRead {
  did: string;
  signal: AbortSignal;
  /** Report a step, as the real loader would. */
  step(step: LoadStep): void;
  /** Finish the read with this outcome (ignored if it already finished). */
  finish(outcome: LoadOutcome): void;
  /** True once the read has resolved (finished or aborted). */
  readonly settled: boolean;
}

export interface FakeLoader extends LoaderPort {
  /** Every load call, in order. */
  readonly reads: FakeRead[];
  /** The most recent read for a DID. */
  last(did: string): FakeRead;
}

/**
 * `racy: true` ignores aborts, like a real read whose result was already on its way when it was
 * cancelled. Tests that claim "a late result is dropped" must use it, or the claim is vacuous.
 */
export function fakeLoader(opts: { racy?: boolean } = {}): FakeLoader {
  const reads: FakeRead[] = [];
  return {
    reads,
    last(did) {
      const found = [...reads].reverse().find((r) => r.did === did);
      if (!found) throw new Error(`no read started for ${did}`);
      return found;
    },
    load(did, signal, onStep) {
      return new Promise<LoadOutcome>((resolve) => {
        let settled = false;
        const settle = (outcome: LoadOutcome) => {
          if (settled) return;
          settled = true;
          resolve(outcome);
        };
        if (!opts.racy) signal.addEventListener('abort', () => settle({ kind: 'cancelled' }), { once: true });
        reads.push({
          did,
          signal,
          step: (s) => onStep(s),
          finish: settle,
          get settled() {
            return settled;
          },
        });
      });
    },
  };
}

/** Let pending promise callbacks run (no timers involved). */
export async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}
