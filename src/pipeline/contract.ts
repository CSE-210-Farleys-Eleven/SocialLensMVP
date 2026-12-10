/**
 * Pipeline module: public contract.
 *
 * This file is the ONLY thing other modules should import from `pipeline`
 * (`import type { ... } from '../pipeline/contract'`). It has no runtime code
 * except constants. See transition/pipeline/README.md for the prose version.
 *
 * Shape of the module:
 *
 *   session ──► registry ──► adapters ──► normalize ──► analytics ──► PipelineOutcome
 *
 * Design rules:
 *  1. Wiring only. The pipeline runs the other modules in order and reports what
 *     each one returned. It never reshapes their data and never decides what a
 *     page should say (failed, partial, zero): that belongs to the consumer.
 *  2. Dependency injection. The other modules' functions arrive in `PipelineDeps`;
 *     nothing here imports another module at runtime.
 *  3. Self-only. One read is about the account of the session it was given.
 *  4. Never rejects. A stage that throws becomes a `PipelineIssue`; the read still
 *     returns whatever the earlier stages produced.
 *  5. Plain JSON out. The session's authenticated `fetch` never appears in the output.
 *  6. Read-only, store nothing: no network writes, no persistence.
 */
import type { AdapterContext, AdapterRequest, AdapterResult } from '../adapters/contract';
import type { AnalyticsInput, AnalyticsResult } from '../analytics/contract';
import type { AuthSession } from '../auth/contract';
import type { NormalizeResult } from '../normalize/contract';
import type { AccountEntry, AccountsRegistryOutput, AuthInput, LoadOptions } from '../registry/contract';

export const PIPELINE_SCHEMA_VERSION = 1 as const;

// ---------------------------------------------------------------------------
// INPUT
// ---------------------------------------------------------------------------

/** What auth's `getSession(did)` returns: the account summary and its authenticated fetch. */
export type PipelineSession = AuthSession;

/** The servers the adapters are told to use; echoed in the output so a consumer can name them. */
export interface PipelineEndpoints {
  plcDirectory: string;
  appView: string;
}

/**
 * The other modules' entry points, injected by the app's entry (and by tests).
 * Signatures are written from each module's contract types.
 */
export interface PipelineDeps {
  /** registry: `loadAccounts`. */
  loadAccounts(auth: AuthInput, opts?: LoadOptions): Promise<AccountsRegistryOutput>;
  /** adapters: `collect`. */
  collect(request: AdapterRequest, opts?: { context?: Partial<AdapterContext> }): Promise<AdapterResult>;
  /** normalize: `normalize`. */
  normalize(result: AdapterResult): NormalizeResult;
  /**
   * analytics: `analyze`, or `analyzeInWorker` bound to a Worker factory.
   * `null` means the calculation did not run or failed.
   */
  analyze(input: AnalyticsInput, signal?: AbortSignal): Promise<AnalyticsResult | null> | AnalyticsResult | null;
  endpoints: PipelineEndpoints;
  /** For public (signed-out) reads. Defaults to each module's own default (global fetch). */
  fetch?: typeof fetch;
  /** Clock. Defaults to `() => new Date()`. */
  now?: () => Date;
  /** Copied into the adapter request, e.g. a lower record cap. */
  adapterOptions?: AdapterRequest['options'];
}

/** The four stages, in order. */
export type PipelineStepId = 'accounts' | 'reading' | 'organising' | 'calculating';

export interface PipelineStep {
  id: PipelineStepId;
  /** 1-based. */
  index: number;
  total: number;
}

export interface ReadOptions {
  /** Aborting cancels the read; it then resolves `{ kind: 'cancelled' }`. */
  signal?: AbortSignal;
  /** Called as each stage starts. */
  onStep?: (step: PipelineStep) => void;
}

// ---------------------------------------------------------------------------
// OUTPUT: plain JSON
// ---------------------------------------------------------------------------

export type PipelineIssueCode =
  /** A stage threw or rejected, which its own contract says it never does. */
  | 'stage-crashed'
  /** The registry returned no entry for the session's own account, so nothing could be read. */
  | 'account-missing'
  /** analytics returned null: the calculation did not run or failed. */
  | 'analysis-unavailable';

export interface PipelineIssue {
  source: 'pipeline';
  code: PipelineIssueCode;
  /** The stage the issue concerns. */
  stage: PipelineStepId;
  severity: 'info' | 'warning' | 'error';
  /** Plain-language, safe to show a user. Never contains tokens. */
  message: string;
  retryable: boolean;
}

/** The registry's output without the ready-made request, which carries the session's fetch. */
export type RegistrySummary = Omit<AccountsRegistryOutput, 'accounts'> & {
  accounts: Omit<AccountEntry, 'request'>[];
};

/** Everything one read produced. A stage that did not run or crashed leaves `null`. */
export interface PipelineRead {
  schemaVersion: typeof PIPELINE_SCHEMA_VERSION;
  /** The account that was read: the session's DID. */
  did: string;
  startedAt: string; // ISO 8601, UTC
  finishedAt: string; // ISO 8601, UTC
  registry: RegistrySummary | null;
  adapters: AdapterResult | null;
  analytics: AnalyticsResult | null;
  endpoints: PipelineEndpoints;
  /** The pipeline's own issues. Each module's issues stay inside that module's output. */
  issues: PipelineIssue[];
}

export type PipelineOutcome = { kind: 'done'; read: PipelineRead } | { kind: 'cancelled' };

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

export interface Pipeline {
  /** Read one signed-in account. Never rejects. */
  read(session: PipelineSession, opts?: ReadOptions): Promise<PipelineOutcome>;
}
