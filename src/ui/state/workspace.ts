/**
 * ui-state: the workspace (spec §5.1, §5.3; task T5a). Plain-JSON state plus a pure reducer.
 *
 * One read state per signed-in account, so reads are independent (US-13.1) and a result can only
 * ever be stored under the account it was requested for (US-13.2). A result is dropped when its
 * account was signed out (US-3.3) or a newer read replaced it (US-4.5): the reducer only accepts
 * events carrying the current request id for that account.
 *
 * Non-JSON parts (AbortControllers, request-id counter) live in read-controller.ts. Session, demo
 * mode, scope and the active page are added in T5b.
 */
import type { LoadOutcome, LoadStep } from '../ports/commands';
import type { Problem, ReadModel } from '../ports/read-model';

export type ReadState =
  | { status: 'loading'; requestId: number; step: LoadStep | null }
  | { status: 'done'; model: ReadModel }
  | { status: 'failed'; problem: Problem }
  | { status: 'cancelled' };

export interface WorkspaceState {
  /** Signed-in accounts, in sign-in order. */
  accounts: { did: string; handle: string }[];
  /** null iff no account is signed in. */
  activeDid: string | null;
  /** By DID. No entry = never read (or forgotten on sign-out). */
  reads: Record<string, ReadState>;
}

export type WorkspaceEvent =
  | { type: 'accounts-changed'; accounts: { did: string; handle: string }[]; activeDid: string | null }
  | { type: 'read-started'; did: string; requestId: number }
  | { type: 'read-step'; did: string; requestId: number; step: LoadStep }
  | { type: 'read-finished'; did: string; requestId: number; outcome: LoadOutcome };

export function initialWorkspace(): WorkspaceState {
  return { accounts: [], activeDid: null, reads: {} };
}

/** Pure. Returns the same object when an event changes nothing, so subscribers can skip work. */
export function workspaceReducer(state: WorkspaceState, event: WorkspaceEvent): WorkspaceState {
  switch (event.type) {
    case 'accounts-changed': {
      const dids = new Set(event.accounts.map((a) => a.did));
      const reads: Record<string, ReadState> = {};
      for (const [did, read] of Object.entries(state.reads)) if (dids.has(did)) reads[did] = read;
      const activeDid = event.activeDid !== null && dids.has(event.activeDid) ? event.activeDid : (event.accounts[0]?.did ?? null);
      return { accounts: event.accounts.map((a) => ({ did: a.did, handle: a.handle })), activeDid, reads };
    }

    case 'read-started': {
      if (!state.accounts.some((a) => a.did === event.did)) return state; // self-only
      return withRead(state, event.did, { status: 'loading', requestId: event.requestId, step: null });
    }

    case 'read-step': {
      if (!isCurrent(state, event.did, event.requestId)) return state;
      return withRead(state, event.did, { status: 'loading', requestId: event.requestId, step: event.step });
    }

    case 'read-finished': {
      if (!isCurrent(state, event.did, event.requestId)) return state; // superseded, cancelled or signed out
      return withRead(state, event.did, settled(event.did, event.outcome));
    }
  }
}

function isCurrent(state: WorkspaceState, did: string, requestId: number): boolean {
  const read = state.reads[did];
  return read?.status === 'loading' && read.requestId === requestId;
}

function withRead(state: WorkspaceState, did: string, read: ReadState): WorkspaceState {
  return { ...state, reads: { ...state.reads, [did]: read } };
}

function settled(did: string, outcome: LoadOutcome): ReadState {
  switch (outcome.kind) {
    case 'done':
      // Defence in depth: never store a model about another account under this DID.
      return outcome.model.did === did
        ? { status: 'done', model: outcome.model }
        : { status: 'failed', problem: { severity: 'error', code: 'session-mismatch', where: null, detail: '', retryable: false } };
    case 'failed':
      return { status: 'failed', problem: outcome.problem };
    case 'cancelled':
      return { status: 'cancelled' };
  }
}

// ---------------------------------------------------------------------------
// Store: the smallest observable container (React reads it with useSyncExternalStore).
// ---------------------------------------------------------------------------

export interface WorkspaceStore {
  getState(): WorkspaceState;
  dispatch(event: WorkspaceEvent): void;
  /** Called after each change (not for ignored events). Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

export function createWorkspaceStore(initial: WorkspaceState = initialWorkspace()): WorkspaceStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch(event) {
      const next = workspaceReducer(state, event);
      if (next === state) return;
      state = next;
      for (const l of [...listeners]) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
