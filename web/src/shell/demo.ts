import { createWorkspaceActions, createWorkspaceStore, SAMPLE_READS } from '../../../src/ui';
import type { LoaderPort, SessionPort, SessionSnapshot, LoadStep } from '../../../src/ui';

export const store = createWorkspaceStore();
const unavailable: SessionSnapshot = { status: 'unavailable', accounts: [], activeDid: null, problems: [] };
const session: SessionPort = {
  start: async () => unavailable,
  signIn: async () => ({ code: 'no-supplier', detail: '', severity: 'info', where: null, retryable: false }),
  switchTo: () => unavailable,
  signOut: async () => unavailable,
  subscribe: () => () => {},
};
const loader: LoaderPort = {
  load: async () => ({ kind: 'failed', problem: { code: 'no-supplier', detail: '', severity: 'info', where: null, retryable: false } }),
};

function delay(signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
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

const demoLoader: LoaderPort = {
  async load(did, signal, onStep) {
    const model = SAMPLE_READS.find(s => s.id === store.getState().demo)?.reads.find(r => r.did === did);
    if (!model) return loader.load(did, signal, onStep);
    const steps: LoadStep['id'][] = ['accounts', 'reading', 'organising', 'calculating'];
    for (const [index, id] of steps.entries()) {
      if (signal.aborted) return { kind: 'cancelled' };
      onStep({ id, index: index + 1, total: steps.length });
      await delay(signal);
    }
    return signal.aborted ? { kind: 'cancelled' } : { kind: 'done', model };
  },
};

export const demoIds = SAMPLE_READS.map(s => s.id);
export const actions = createWorkspaceActions({
  store, session, loader,
  demo: {
    loader: demoLoader,
    accounts: id => SAMPLE_READS.find(s => s.id === id)?.reads.map(r => ({
      did: r.did, handle: r.subject.handle ?? r.did,
    })) ?? [],
  },
});
