/**
 * Demo mode: the same screens as live data, fed from the ui's sample reads instead of the network
 * (US-10.2). Nothing here contacts a server or a session.
 */
import { SAMPLE_READS } from '../../../src/ui';
import type { LoaderPort, LoadStep, WorkspaceDeps, WorkspaceStore } from '../../../src/ui';

export const demoIds: string[] = SAMPLE_READS.map((s) => s.id);

/** A short pause per step so the loading screen is visible; ends early when the read is cancelled. */
function delay(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) { resolve(); return; }
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, 160);
    signal.addEventListener('abort', finish, { once: true });
  });
}

const STEPS: LoadStep['id'][] = ['accounts', 'reading', 'organising', 'calculating'];

/** The demo slot of the workspace: sample accounts and a loader that plays a sample read. */
export function createDemo(store: WorkspaceStore): WorkspaceDeps['demo'] {
  const loader: LoaderPort = {
    async load(did, signal, onStep) {
      const model = SAMPLE_READS.find((s) => s.id === store.getState().demo)?.reads.find((r) => r.did === did);
      if (!model) return { kind: 'failed', problem: { code: 'no-supplier', detail: '', severity: 'info', where: null, retryable: false } };
      for (const [index, id] of STEPS.entries()) {
        if (signal.aborted) return { kind: 'cancelled' };
        onStep({ id, index: index + 1, total: STEPS.length });
        await delay(signal);
      }
      return signal.aborted ? { kind: 'cancelled' } : { kind: 'done', model };
    },
  };
  return {
    loader,
    accounts: (id) => SAMPLE_READS.find((s) => s.id === id)?.reads.map((r) => ({ did: r.did, handle: r.subject.handle ?? r.did })) ?? [],
  };
}
