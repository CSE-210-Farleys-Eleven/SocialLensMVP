/**
 * ui-state: runs reads through the LoaderPort (task T5a). Owns the non-JSON parts the reducer
 * cannot hold: one AbortController per account and a request-id counter.
 *
 *   start(did)   stops any running read for that account, then starts a new one (US-4.5)
 *   cancel(did)  shows "cancelled" at once and aborts the read (US-4.2)
 *   sign-out     reads for accounts no longer signed in are aborted automatically (US-3.3)
 *   scenario     reads the store stops tracking (e.g. a demo scenario switch) are aborted too
 *
 * Every event carries its request id; the reducer drops events from anything but the current read.
 */
import type { LoaderPort } from '../ports/commands';
import type { WorkspaceStore } from './workspace';

export interface ReadController {
  start(did: string): void;
  cancel(did: string): void;
  /** True while this controller has a read in flight for the account. */
  isRunning(did: string): boolean;
  /**
   * Abort everything and stop listening to the store. A disposed controller never dispatches
   * again: a loader that resolves after its abort is ignored (PR #22 review).
   */
  dispose(): void;
}

export interface ReadControllerDeps {
  loader: LoaderPort;
  store: WorkspaceStore;
  /**
   * Request ids must be unique for the store's whole life, across controllers: a controller made
   * after a restart must not reuse an id an old, still-resolving read carries. Defaults to a
   * counter local to this controller.
   */
  nextRequestId?: () => number;
}

export function createReadController(deps: ReadControllerDeps): ReadController {
  const { loader, store } = deps;
  const running = new Map<string, { requestId: number; abort: AbortController }>();
  let lastRequestId = 0;
  const nextRequestId = deps.nextRequestId ?? (() => ++lastRequestId);
  let closed = false;

  const stop = (did: string) => {
    const read = running.get(did);
    if (!read) return undefined;
    running.delete(did);
    read.abort.abort();
    return read;
  };

  // Abort every running read the store no longer tracks as the current one for its account:
  // accounts that signed out, and reads of an outgoing demo scenario (entering or leaving the demo
  // resets the store's reads), including accounts the next scenario shares (PR #22 review).
  // Order-independent: start() dispatches 'read-started' before the store calls this listener, so a
  // read that just started is already current and is never stopped here.
  const unsubscribe = store.subscribe(() => {
    const { accounts, reads } = store.getState();
    const signedIn = new Set(accounts.map((a) => a.did));
    for (const [did, read] of [...running]) {
      const tracked = reads[did];
      const current = tracked?.status === 'loading' && tracked.requestId === read.requestId;
      if (!signedIn.has(did) || !current) stop(did);
    }
  });

  return {
    start(did) {
      if (closed) return; // disposed: never start a read again
      if (!store.getState().accounts.some((a) => a.did === did)) return; // self-only
      stop(did);
      const requestId = nextRequestId();
      const abort = new AbortController();
      running.set(did, { requestId, abort });
      store.dispatch({ type: 'read-started', did, requestId });
      void loader
        .load(did, abort.signal, (step) => {
          if (!closed) store.dispatch({ type: 'read-step', did, requestId, step });
        })
        .then((outcome) => {
          if (closed) return; // disposed: a late result must not reach the store
          if (running.get(did)?.requestId === requestId) running.delete(did);
          store.dispatch({ type: 'read-finished', did, requestId, outcome });
        });
    },

    isRunning: (did) => running.has(did),

    cancel(did) {
      const current = store.getState().reads[did];
      const read = running.get(did);
      if (!read || current?.status !== 'loading') return;
      // Show "cancelled" before aborting, so the UI responds at once.
      store.dispatch({ type: 'read-finished', did, requestId: read.requestId, outcome: { kind: 'cancelled' } });
      stop(did);
    },

    dispose() {
      closed = true;
      unsubscribe();
      for (const did of [...running.keys()]) stop(did);
    },
  };
}
