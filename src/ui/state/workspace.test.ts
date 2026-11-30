import { describe, expect, it } from 'vitest';
import type { Problem, ReadModel } from '../ports/read-model';
import { SAMPLE_READS } from '../samples/read-models';
import { fakeLoader, flush } from './fakes';
import { createReadController } from './read-controller';
import { createWorkspaceStore, initialWorkspace, workspaceReducer, type WorkspaceState } from './workspace';

const [A, B] = SAMPLE_READS.find((s) => s.id === 'two-accounts')!.reads as [ReadModel, ReadModel];
const accounts = [
  { did: A.did, handle: A.subject.handle! },
  { did: B.did, handle: B.subject.handle! },
];
const failure: Problem = { severity: 'error', code: 'network', where: null, detail: 'Network unreachable.', retryable: true };

function setup(signedIn = accounts, loaderOpts: { racy?: boolean } = {}) {
  const store = createWorkspaceStore();
  store.dispatch({ type: 'accounts-changed', accounts: signedIn, activeDid: signedIn[0]?.did ?? null });
  const loader = fakeLoader(loaderOpts);
  const reads = createReadController({ loader, store });
  return { store, loader, reads, state: () => store.getState() };
}

describe('workspace reads (T5a)', () => {
  it('US-4.1 a running read records each step in order, for "step k of n"', () => {
    const { loader, reads, state } = setup();
    reads.start(A.did);
    expect(state().reads[A.did]).toEqual({ status: 'loading', requestId: 1, step: null });
    loader.last(A.did).step({ id: 'reading', index: 2, total: 4 });
    expect(state().reads[A.did]).toEqual({ status: 'loading', requestId: 1, step: { id: 'reading', index: 2, total: 4 } });
  });

  it('a finished read keeps its ReadModel under its own account', async () => {
    const { loader, reads, state } = setup();
    reads.start(A.did);
    loader.last(A.did).finish({ kind: 'done', model: A });
    await flush();
    expect(state().reads[A.did]).toEqual({ status: 'done', model: A });
  });

  it('US-4.2 Cancel shows cancelled at once, aborts the read, and a late result is not kept', async () => {
    const { loader, reads, state } = setup(accounts, { racy: true });
    reads.start(A.did);
    const read = loader.last(A.did);
    reads.cancel(A.did);
    expect(state().reads[A.did]).toEqual({ status: 'cancelled' });
    expect(read.signal.aborted).toBe(true);
    read.finish({ kind: 'done', model: A }); // the result was already on its way
    await flush();
    expect(state().reads[A.did]).toEqual({ status: 'cancelled' });
  });

  it('US-4.3 a failed read shows the problem and keeps no data', async () => {
    const { loader, reads, state } = setup();
    reads.start(A.did);
    loader.last(A.did).finish({ kind: 'failed', problem: failure });
    await flush();
    expect(state().reads[A.did]).toEqual({ status: 'failed', problem: failure });
  });

  it('US-4.5 a new read for the same account stops the old one, and only the new result is kept', async () => {
    const { loader, reads, state } = setup();
    reads.start(A.did);
    const first = loader.last(A.did);
    reads.start(A.did);
    const second = loader.last(A.did);
    expect(first.signal.aborted).toBe(true);
    expect(state().reads[A.did]).toMatchObject({ status: 'loading', requestId: 2 });

    first.step({ id: 'calculating', index: 4, total: 4 }); // a step from the old read is ignored
    expect(state().reads[A.did]).toEqual({ status: 'loading', requestId: 2, step: null });

    second.finish({ kind: 'done', model: A });
    await flush();
    expect(state().reads[A.did]).toEqual({ status: 'done', model: A });
  });

  it('US-4.5 a result from the replaced read that arrives late never overwrites the new read', async () => {
    const { loader, reads, state } = setup(accounts, { racy: true });
    reads.start(A.did);
    const first = loader.last(A.did);
    reads.start(A.did);
    const second = loader.last(A.did);

    first.finish({ kind: 'failed', problem: failure }); // old read's result arrives while the new one runs
    await flush();
    expect(state().reads[A.did]).toEqual({ status: 'loading', requestId: 2, step: null });

    second.finish({ kind: 'done', model: A });
    first.finish({ kind: 'cancelled' }); // and anything later from the old read is ignored too
    await flush();
    expect(state().reads[A.did]).toEqual({ status: 'done', model: A });
  });

  it('US-3.3 when an account is signed out mid-read, its read is stopped and its late result is never shown', async () => {
    const { store, loader, reads, state } = setup(accounts, { racy: true });
    reads.start(B.did);
    const read = loader.last(B.did);
    store.dispatch({ type: 'accounts-changed', accounts: [accounts[0]!], activeDid: A.did });
    expect(read.signal.aborted).toBe(true);
    expect(state().reads[B.did]).toBeUndefined();
    read.finish({ kind: 'done', model: B });
    await flush();
    expect(state().reads[B.did]).toBeUndefined();
  });

  it('US-13.1 reads are independent: one account failing does not touch the other', async () => {
    const { loader, reads, state } = setup();
    reads.start(A.did);
    reads.start(B.did);
    loader.last(B.did).finish({ kind: 'failed', problem: failure });
    loader.last(A.did).finish({ kind: 'done', model: A });
    await flush();
    expect(state().reads[A.did]).toEqual({ status: 'done', model: A });
    expect(state().reads[B.did]).toEqual({ status: 'failed', problem: failure });
  });

  it('US-13.2 a read for an account switched away from finishes under its own account, never the active one', async () => {
    const { store, loader, reads, state } = setup();
    reads.start(B.did);
    store.dispatch({ type: 'accounts-changed', accounts, activeDid: A.did }); // switch to A while B reads
    loader.last(B.did).finish({ kind: 'done', model: B });
    await flush();
    expect(state().reads[B.did]).toEqual({ status: 'done', model: B });
    expect(state().reads[A.did]).toBeUndefined();
    expect(state().activeDid).toBe(A.did);
  });

  it('self-only: a read is never started for an account that is not signed in', () => {
    const { loader, reads, state } = setup([accounts[0]!]);
    reads.start(B.did);
    expect(loader.reads).toHaveLength(0);
    expect(state().reads[B.did]).toBeUndefined();
  });

  it('a result whose model is about a different account is not stored (defence in depth)', async () => {
    const { loader, reads, state } = setup();
    reads.start(A.did);
    loader.last(A.did).finish({ kind: 'done', model: B });
    await flush();
    expect(state().reads[A.did]).toEqual({
      status: 'failed',
      problem: { severity: 'error', code: 'session-mismatch', where: null, detail: '', retryable: false },
    });
  });
});

describe('workspace reducer and store', () => {
  it('state is plain JSON', async () => {
    const { loader, reads, state } = setup();
    reads.start(A.did);
    loader.last(A.did).finish({ kind: 'done', model: A });
    await flush();
    const s: WorkspaceState = state();
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('an ignored event returns the same state object, and subscribers are not notified', () => {
    const before = workspaceReducer(initialWorkspace(), { type: 'accounts-changed', accounts, activeDid: A.did });
    const after = workspaceReducer(before, { type: 'read-step', did: A.did, requestId: 99, step: { id: 'reading', index: 2, total: 4 } });
    expect(after).toBe(before);

    const store = createWorkspaceStore();
    let calls = 0;
    store.subscribe(() => calls++);
    store.dispatch({ type: 'read-step', did: A.did, requestId: 1, step: { id: 'reading', index: 2, total: 4 } });
    expect(calls).toBe(0);
    store.dispatch({ type: 'accounts-changed', accounts, activeDid: A.did });
    expect(calls).toBe(1);
  });
});
