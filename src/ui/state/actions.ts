/**
 * ui-state: what the UI can do (task T5b). Pages call these; they call the ports and dispatch
 * events. No React, no DOM, no fetch.
 *
 * Reads start on demand: for the active account when one is on screen without a read (after
 * sign-in, US-2.2; after switching, US-13.1; on entering the demo). Live and demo accounts are read
 * through the same LoaderPort interface (US-10.2); a routing loader picks the demo or live
 * implementation by the mode at the moment a read starts.
 */
import type { LoaderPort, SessionPort } from '../ports/commands';
import { createReadController } from './read-controller';
import type { PageId, Scope, WorkspaceStore } from './workspace';

export interface WorkspaceDeps {
  store: WorkspaceStore;
  session: SessionPort;
  /** The live loader. */
  loader: LoaderPort;
  demo: {
    /** The accounts of a demo scenario, in order. */
    accounts(scenario: string): { did: string; handle: string }[];
    loader: LoaderPort;
  };
}

export interface WorkspaceActions {
  /** Call once on page load. Completes a pending sign-in and starts the first read. */
  start(): Promise<void>;
  signIn(handle: string): Promise<void>;
  signOut(did: string): Promise<void>;
  switchTo(did: string): void;
  readAgain(did: string): void;
  cancel(did: string): void;
  enterDemo(scenario: string): void;
  leaveDemo(): void;
  selectPage(page: PageId): void;
  selectScope(scope: Scope): void;
  /**
   * Stop listening and abort running reads. Session results that arrive afterwards are ignored and
   * no new read starts until start() is called again (which makes an unmount/remount safe).
   */
  dispose(): void;
}

export function createWorkspaceActions(deps: WorkspaceDeps): WorkspaceActions {
  const { store, session } = deps;

  const routingLoader: LoaderPort = {
    load: (did, signal, onStep) => (store.getState().mode === 'demo' ? deps.demo.loader : deps.loader).load(did, signal, onStep),
  };
  // One request-id sequence for every controller this workspace creates, so a read started after a
  // restart can never share an id with an old read that resolves late (PR #22 review).
  let lastRequestId = 0;
  const newReads = () => createReadController({ loader: routingLoader, store, nextRequestId: () => ++lastRequestId });
  let reads = newReads();
  let readsDisposed = false;

  /**
   * Bumped by dispose(). A session call compares the generation it started in with the current one
   * after its await, so a result that arrives after dispose() changes nothing (PR #22 review). A
   * later start() works again, so an unmount/remount (React StrictMode) is safe.
   */
  let generation = 0;

  /**
   * Start a read for the account on screen if it has none yet, or if the store shows it loading but
   * no read is in flight for it (it was aborted by dispose(); after a restart it would otherwise
   * stay "loading" forever).
   */
  const readActiveIfNeeded = () => {
    const { activeDid, reads: current } = store.getState();
    if (activeDid === null) return;
    const read = current[activeDid];
    if (read === undefined || (read.status === 'loading' && !reads.isRunning(activeDid))) reads.start(activeDid);
  };

  let unsubscribe: (() => void) | null = null;

  return {
    async start() {
      if (readsDisposed) {
        reads = newReads();
        readsDisposed = false;
      }
      const mine = generation;
      const snapshot = await session.start();
      if (mine !== generation) return; // disposed while waiting
      store.dispatch({ type: 'session-changed', snapshot });
      unsubscribe ??= session.subscribe((next) => {
        store.dispatch({ type: 'session-changed', snapshot: next });
        if (store.getState().mode === 'live') readActiveIfNeeded();
      });
      if (store.getState().mode === 'live') readActiveIfNeeded();
    },

    async signIn(handle) {
      store.dispatch({ type: 'sign-in-started' });
      const mine = generation;
      const problem = await session.signIn(handle);
      if (mine !== generation) return; // disposed while waiting
      // null: the page is navigating to the provider; it stays pending until then.
      if (problem) store.dispatch({ type: 'sign-in-failed', problem });
    },

    async signOut(did) {
      const mine = generation;
      const snapshot = await session.signOut(did);
      if (mine !== generation) return; // disposed while waiting
      store.dispatch({ type: 'session-changed', snapshot });
      if (store.getState().mode === 'live') readActiveIfNeeded();
    },

    switchTo(did) {
      if (store.getState().mode === 'demo') store.dispatch({ type: 'active-selected', did });
      else store.dispatch({ type: 'session-changed', snapshot: session.switchTo(did) });
      readActiveIfNeeded();
    },

    readAgain: (did) => reads.start(did),
    cancel: (did) => reads.cancel(did),

    enterDemo(scenario) {
      store.dispatch({ type: 'demo-entered', demo: scenario, accounts: deps.demo.accounts(scenario) });
      readActiveIfNeeded();
    },

    leaveDemo() {
      store.dispatch({ type: 'demo-left' });
      readActiveIfNeeded();
    },

    selectPage: (page) => store.dispatch({ type: 'page-selected', page }),
    selectScope: (scope) => store.dispatch({ type: 'scope-selected', scope }),

    dispose() {
      generation += 1;
      unsubscribe?.();
      unsubscribe = null;
      reads.dispose();
      readsDisposed = true;
    },
  };
}
