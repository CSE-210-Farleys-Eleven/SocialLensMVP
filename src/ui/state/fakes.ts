/**
 * Test doubles for ui-state (test-only). A fake LoaderPort whose reads the test finishes by hand,
 * so no timers are needed. It honours the LoaderPort contract: aborting the signal resolves the
 * read with `{ kind: 'cancelled' }`.
 */
import type { LoaderPort, LoadOutcome, LoadStep } from '../ports/commands';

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
