/**
 * ui ports: what the UI asks the outside world to do. Spec: transition/ui/SPEC.md §6.
 *
 * Implemented in the composition root (web/src/shell/): a live version over auth, registry,
 * adapters, normalize and analytics, and a demo version over the samples. ui-state calls these
 * and cannot tell the two apart (US-10.2). Snapshots and outcomes are plain JSON; the port
 * interfaces themselves are not.
 */
import type { Problem, ReadModel } from './read-model';

/** Injected time source; tests use a fixed clock. */
export interface Clock {
  /** Current time as an ISO 8601 UTC string. */
  now(): string;
}

/** Sign-in state, in UI terms. */
export interface SessionSnapshot {
  /** 'unavailable': live sign-in cannot work in this browser (e.g. storage blocked); the demo still works. */
  status: 'signed-out' | 'signed-in' | 'unavailable';
  /** Accounts the user proved they own, in sign-in order. */
  accounts: { did: string; handle: string }[];
  /** null iff signed out or unavailable. */
  activeDid: string | null;
  /** Problems from the most recent session action. */
  problems: Problem[];
}

export interface SessionPort {
  /** Call once on page load (completes a pending sign-in redirect). Never rejects. */
  start(): Promise<SessionSnapshot>;
  /** Resolves null once the page is navigating to the provider, or with a problem. Never rejects. */
  signIn(handle: string): Promise<Problem | null>;
  /** Make a signed-in account active. Unknown DIDs are ignored. */
  switchTo(did: string): SessionSnapshot;
  /** Sign out one account. Never rejects. */
  signOut(did: string): Promise<SessionSnapshot>;
  /** Called on every change, including expiry and sign-out elsewhere. Returns an unsubscribe function. */
  subscribe(listener: (snapshot: SessionSnapshot) => void): () => void;
}

/** One step of a read, for "step k of n" (US-4.1). */
export interface LoadStep {
  id: 'accounts' | 'reading' | 'organising' | 'calculating';
  /** 1-based. */
  index: number;
  total: number;
}

export type LoadOutcome =
  | { kind: 'done'; model: ReadModel }
  | { kind: 'failed'; problem: Problem }
  | { kind: 'cancelled' };

export interface LoaderPort {
  /**
   * Read one account's public data. Never rejects. Aborting `signal` cancels the read and
   * resolves `{ kind: 'cancelled' }`. Superseding and dropping stale outcomes is ui-state's job.
   */
  load(did: string, signal: AbortSignal, onStep: (step: LoadStep) => void): Promise<LoadOutcome>;
}
