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
  const now = deps.now ?? (() => new Date());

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
        did: session.info.did,
        startedAt: now().toISOString(),
        finishedAt: '',
        registry: null,
        adapters: null,
        analytics: null,
        endpoints: { ...deps.endpoints },
        issues: [],
      };
      const done = (): PipelineOutcome => ({ kind: 'done', read: { ...read, finishedAt: now().toISOString() } });
      /** Options every network stage takes, leaving out what was not injected. */
      const shared = {
        ...(deps.fetch ? { fetch: deps.fetch } : {}),
        ...(deps.now ? { now: deps.now } : {}),
        ...(signal ? { signal } : {}),
      };

      // 1. accounts: which collections to read, and the ready-made request.
      if (cancelled()) return { kind: 'cancelled' };
      announce('accounts');
      let registry: AccountsRegistryOutput;
      try {
        registry = await deps.loadAccounts(session, {
          ...shared,
          ...(deps.adapterOptions ? { adapterOptions: deps.adapterOptions } : {}),
        });
      } catch {
        if (cancelled()) return { kind: 'cancelled' };
        read.issues.push(crashed('accounts'));
        return done();
      }
      if (cancelled()) return { kind: 'cancelled' };
      read.registry = summarize(registry, session.info.did);
      const request = registry.accounts.find((a) => a.did === session.info.did)?.request;
      if (!request) {
        read.issues.push({
          source: 'pipeline',
          code: 'account-missing',
          stage: 'accounts',
          severity: 'error',
          message: 'The signed-in account was not found, so nothing was read.',
          retryable: true,
        });
        return done();
      }

      // 2. reading: the network.
      announce('reading');
      try {
        read.adapters = await deps.collect(request, { context: { ...shared, endpoints: { ...deps.endpoints } } });
      } catch {
        if (cancelled()) return { kind: 'cancelled' };
        read.issues.push(crashed('reading'));
        return done();
      }
      if (cancelled()) return { kind: 'cancelled' };

      // 3. organising.
      announce('organising');
      let normalized;
      try {
        normalized = deps.normalize(read.adapters);
      } catch {
        read.issues.push(crashed('organising'));
        return done();
      }
      if (cancelled()) return { kind: 'cancelled' };

      // 4. calculating.
      announce('calculating');
      try {
        read.analytics = await deps.analyze(normalized, signal);
      } catch {
        if (cancelled()) return { kind: 'cancelled' };
        read.issues.push(crashed('calculating'));
        return done();
      }
      if (cancelled()) return { kind: 'cancelled' };
      if (read.analytics === null) {
        read.issues.push({
          source: 'pipeline',
          code: 'analysis-unavailable',
          stage: 'calculating',
          severity: 'warning',
          message: 'The summary could not be calculated. What was read is still shown.',
          retryable: true,
        });
      }
      return done();
    },
  };
}
