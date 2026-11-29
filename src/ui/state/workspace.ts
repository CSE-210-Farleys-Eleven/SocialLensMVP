/**
 * ui-state: the workspace (spec §5.1, §5.3; tasks T5a, T5b). Plain-JSON state plus a pure reducer.
 *
 * Reads (T5a): one read state per account, so reads are independent (US-13.1) and a result can only
 * ever be stored under the account it was requested for (US-13.2). A result is dropped when its
 * account was signed out (US-3.3) or a newer read replaced it (US-4.5): the reducer only accepts
 * events carrying the current request id for that account.
 *
 * Session and modes (T5b): `accounts` / `activeDid` are the accounts on screen. In live mode they
 * follow the session; in demo mode they are the demo scenario's accounts, and the session is kept
 * aside in `session` so leaving the demo restores it without mixing live and demo accounts.
 *
 * Non-JSON parts (AbortControllers, request ids, port calls) live in read-controller.ts and actions.ts.
 */
import type { LoadOutcome, LoadStep, SessionSnapshot } from '../ports/commands';
import type { Problem, ReadModel } from '../ports/read-model';

export type ReadState =
  | { status: 'loading'; requestId: number; step: LoadStep | null }
  | { status: 'done'; model: ReadModel }
  | { status: 'failed'; problem: Problem }
  | { status: 'cancelled' };

export type PageId = 'overview' | 'privacy' | 'activity' | 'engagement' | 'accounts';
/** Which accounts a page shows: the active one, or all of them (US-13.4, a Should). */
export type Scope = 'active' | 'all';

/** The last session snapshot, plus 'starting' before the session port has answered. */
export interface SessionView {
  status: 'starting' | SessionSnapshot['status'];
  accounts: { did: string; handle: string }[];
  activeDid: string | null;
  problems: Problem[];
}

export interface WorkspaceState {
  mode: 'live' | 'demo';
  /** The demo scenario id while in demo mode, else null. */
  demo: string | null;
  /** The live session, kept even while the demo is shown. */
  session: SessionView;
  /** True from pressing Sign in until the provider page opens or sign-in fails (US-2.1). */
  signInPending: boolean;
  /** The accounts on screen, in order: the live session's in live mode, the scenario's in demo mode. */
  accounts: { did: string; handle: string }[];
  /** null iff there is no account on screen. */
  activeDid: string | null;
  /** By DID. No entry = never read (or forgotten on sign-out). */
  reads: Record<string, ReadState>;
  scope: Scope;
  page: PageId;
}

type Account = { did: string; handle: string };

export type WorkspaceEvent =
  | { type: 'accounts-changed'; accounts: Account[]; activeDid: string | null }
  | { type: 'read-started'; did: string; requestId: number }
  | { type: 'read-step'; did: string; requestId: number; step: LoadStep }
  | { type: 'read-finished'; did: string; requestId: number; outcome: LoadOutcome }
  | { type: 'session-changed'; snapshot: SessionSnapshot }
  | { type: 'sign-in-started' }
  | { type: 'sign-in-failed'; problem: Problem }
  | { type: 'demo-entered'; demo: string; accounts: Account[] }
  | { type: 'demo-left' }
  | { type: 'active-selected'; did: string }
  | { type: 'page-selected'; page: PageId }
  | { type: 'scope-selected'; scope: Scope };

export function initialWorkspace(): WorkspaceState {
  return {
    mode: 'live',
    demo: null,
    session: { status: 'starting', accounts: [], activeDid: null, problems: [] },
    signInPending: false,
    accounts: [],
    activeDid: null,
    reads: {},
    scope: 'active',
    page: 'overview',
  };
}

/** The read of the account on screen, or null. Pages read data only through this (US-13.2). */
export function activeRead(state: WorkspaceState): ReadState | null {
  return state.activeDid === null ? null : (state.reads[state.activeDid] ?? null);
}

/** Pure. Returns the same object when an event changes nothing, so subscribers can skip work. */
export function workspaceReducer(state: WorkspaceState, event: WorkspaceEvent): WorkspaceState {
  switch (event.type) {
    case 'accounts-changed':
      return withAccounts(state, event.accounts, event.activeDid);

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

    case 'session-changed': {
      const s = event.snapshot;
      const session: SessionView = {
        status: s.status,
        accounts: s.accounts.map(copyAccount),
        activeDid: s.activeDid,
        problems: s.problems,
      };
      const next = { ...state, session, signInPending: s.status === 'signed-in' ? false : state.signInPending };
      // In demo mode the live session is remembered but not shown (no mixing of live and demo accounts).
      return state.mode === 'live' ? withAccounts(next, s.accounts, s.activeDid) : next;
    }

    case 'sign-in-started':
      return state.signInPending ? state : { ...state, signInPending: true, session: { ...state.session, problems: [] } };

    case 'sign-in-failed':
      return { ...state, signInPending: false, session: { ...state.session, problems: [event.problem] } };

    case 'demo-entered':
      return {
        ...state,
        mode: 'demo',
        demo: event.demo,
        accounts: event.accounts.map(copyAccount),
        activeDid: event.accounts[0]?.did ?? null,
        reads: {},
        scope: 'active',
        page: 'overview',
      };

    case 'demo-left':
      if (state.mode !== 'demo') return state;
      return {
        ...state,
        mode: 'live',
        demo: null,
        accounts: state.session.accounts.map(copyAccount),
        activeDid: state.session.activeDid,
        reads: {}, // nothing from the demo is kept
        scope: 'active',
        page: 'overview',
      };

    case 'active-selected':
      if (event.did === state.activeDid || !state.accounts.some((a) => a.did === event.did)) return state;
      return { ...state, activeDid: event.did };

    case 'page-selected':
      return event.page === state.page ? state : { ...state, page: event.page };

    case 'scope-selected':
      return event.scope === state.scope ? state : { ...state, scope: event.scope };
  }
}

const copyAccount = (a: Account): Account => ({ did: a.did, handle: a.handle });

/** Replace the accounts on screen; reads for accounts no longer present are forgotten (US-3.1, US-3.2). */
function withAccounts(state: WorkspaceState, accounts: Account[], requestedActive: string | null): WorkspaceState {
  const dids = new Set(accounts.map((a) => a.did));
  const reads: Record<string, ReadState> = {};
  for (const [did, read] of Object.entries(state.reads)) if (dids.has(did)) reads[did] = read;
  const activeDid = requestedActive !== null && dids.has(requestedActive) ? requestedActive : (accounts[0]?.did ?? null);
  return { ...state, accounts: accounts.map(copyAccount), activeDid, reads };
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
