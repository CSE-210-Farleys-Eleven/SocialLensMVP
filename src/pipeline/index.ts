/**
 * Pipeline: runs registry → adapters → normalize → analytics for one signed-in account.
 * Contract: ./contract.ts and transition/pipeline/README.md.
 *
 * Wiring only. Every stage is injected; this file calls them in order, passes each the previous
 * output, and reports what came back. It holds no rule about the data itself.
 */
import {
  PIPELINE_SCHEMA_VERSION,
  type Pipeline,
  type PipelineDeps,
  type PipelineIssue,
  type PipelineOutcome,
  type PipelineRead,
  type PipelineStepId,
  type RegistrySummary,
} from './contract';
import type { AdapterRequest } from '../adapters/contract';
import type { AccountsRegistryOutput } from '../registry/contract';

export * from './contract';

const STEPS: readonly PipelineStepId[] = ['accounts', 'reading', 'organising', 'calculating'];

const WHAT: Record<PipelineStepId, string> = {
  accounts: 'Listing your apps',
  reading: 'Reading your public data',
  organising: 'Organising what was read',
  calculating: 'Calculating the summary',
};

/** A stage broke its "never throws" contract. The thrown message is not passed on. */
const crashed = (stage: PipelineStepId): PipelineIssue => ({
  source: 'pipeline',
  code: 'stage-crashed',
  stage,
  severity: 'error',
  message: `${WHAT[stage]} stopped unexpectedly.`,
  retryable: true,
});

/** The registry output for one account, without the request that carries the session's fetch. */
function summarize(output: AccountsRegistryOutput, did: string): RegistrySummary {
  return {
    ...output,
    accounts: output.accounts
      .filter((a) => a.did === did)
      .map(({ request: _request, ...rest }) => rest),
  };
}

export function createPipeline(deps: PipelineDeps): Pipeline {
  /** The injected clock, or the system's when it is missing or throws. */
  const timestamp = (): string => {
    try {
      if (deps.now) return deps.now().toISOString();
    } catch {
      // fall through
    }
    return new Date().toISOString();
  };

  return {
    async read(session, opts = {}): Promise<PipelineOutcome> {
      const { signal, onStep } = opts;
      const cancelled = () => signal?.aborted === true;
      const announce = (id: PipelineStepId) => {
        try {
          onStep?.({ id, index: STEPS.indexOf(id) + 1, total: STEPS.length });
        } catch {
          // A listener's failure is not the read's failure.
        }
      };

      const read: PipelineRead = {
        schemaVersion: PIPELINE_SCHEMA_VERSION,
        did: typeof session?.info?.did === 'string' ? session.info.did : '',
        startedAt: timestamp(),
        finishedAt: '',
        registry: null,
        adapters: null,
        analytics: null,
        endpoints: { ...deps.endpoints },
        issues: [],
      };
      const done = (): PipelineOutcome => ({ kind: 'done', read: { ...read, finishedAt: timestamp() } });
      /** Options every network stage takes, leaving out what was not injected. */
      const shared = {
        ...(deps.fetch ? { fetch: deps.fetch } : {}),
        ...(deps.now ? { now: deps.now } : {}),
        ...(signal ? { signal } : {}),
      };

      // Each stage runs inside its own try, including the handling of what it returned, so a
      // dependency that breaks its contract (throws, or returns the wrong shape) becomes an issue.
      let stage: PipelineStepId = 'accounts';
      try {
        // 1. accounts: which collections to read, and the ready-made request.
        if (cancelled()) return { kind: 'cancelled' };
        if (read.did === '') throw new Error('no session'); // nothing may be read without an account
        announce(stage);
        const registry = await deps.loadAccounts(session, {
          ...shared,
          ...(deps.adapterOptions ? { adapterOptions: deps.adapterOptions } : {}),
        });
        if (cancelled()) return { kind: 'cancelled' };
        const request: AdapterRequest | undefined = registry.accounts.find((a) => a.did === read.did)?.request;
        read.registry = summarize(registry, read.did);
        if (!request) {
          read.issues.push({
            source: 'pipeline',
            code: 'account-missing',
            stage,
            severity: 'error',
            message: 'The signed-in account was not found, so nothing was read.',
            retryable: false,
          });
          return done();
        }

        // 2. reading: the network.
        stage = 'reading';
        announce(stage);
        read.adapters = (await deps.collect(request, { context: { ...shared, endpoints: { ...deps.endpoints } } })) ?? null;
        if (cancelled()) return { kind: 'cancelled' };
        if (read.adapters === null) throw new Error('no adapter result');

        // 3. organising.
        stage = 'organising';
        announce(stage);
        const normalized = deps.normalize(read.adapters);
        if (cancelled()) return { kind: 'cancelled' };

        // 4. calculating.
        stage = 'calculating';
        announce(stage);
        read.analytics = (await deps.analyze(normalized, signal)) ?? null;
        if (cancelled()) return { kind: 'cancelled' };
        if (read.analytics === null) {
          read.issues.push({
            source: 'pipeline',
            code: 'analysis-unavailable',
            stage,
            severity: 'warning',
            message: 'The summary could not be calculated. What was read is still shown.',
            retryable: true,
          });
        }
        return done();
      } catch {
        if (cancelled()) return { kind: 'cancelled' };
        if (stage === 'accounts') read.registry = null;
        read.issues.push(crashed(stage));
        return done();
      }
    },
  };
}
