/**
 * ui-state: runs reads through the LoaderPort (task T5a). Owns the non-JSON parts the reducer
 * cannot hold: one AbortController per account and a request-id counter.
 *
 *   start(did)   stops any running read for that account, then starts a new one (US-4.5)
 *   cancel(did)  shows "cancelled" at once and aborts the read (US-4.2)
 *   sign-out     reads for accounts no longer signed in are aborted automatically (US-3.3)
 *
 * Every event carries its request id; the reducer drops events from anything but the current read.
 */
import type { LoaderPort } from '../ports/commands';
import type { WorkspaceStore } from './workspace';

export interface ReadController {
  start(did: string): void;
  cancel(did: string): void;
  /** Abort everything and stop listening to the store. */
  dispose(): void;
}

export function createReadController(deps: { loader: LoaderPort; store: WorkspaceStore }): ReadController {
  const { loader, store } = deps;
  const running = new Map<string, { requestId: number; abort: AbortController }>();
  let lastRequestId = 0;
  let closed = false;

  const stop = (did: string) => {
    const read = running.get(did);
    if (!read) return undefined;
    running.delete(did);
    read.abort.abort();
    return read;
  };

  // Abort reads for accounts that are no longer signed in.
  const unsubscribe = store.subscribe(() => {
    const signedIn = new Set(store.getState().accounts.map((a) => a.did));
    for (const did of [...running.keys()]) if (!signedIn.has(did)) stop(did);
  });

  return {
    start(did) {
      if (closed) return; // disposed: never start a read again
      if (!store.getState().accounts.some((a) => a.did === did)) return; // self-only
      stop(did);
      const requestId = ++lastRequestId;
      const abort = new AbortController();
      running.set(did, { requestId, abort });
      store.dispatch({ type: 'read-started', did, requestId });
      void loader
        .load(did, abort.signal, (step) => store.dispatch({ type: 'read-step', did, requestId, step }))
        .then((outcome) => {
          if (running.get(did)?.requestId === requestId) running.delete(did);
          store.dispatch({ type: 'read-finished', did, requestId, outcome });
        });
    },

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
