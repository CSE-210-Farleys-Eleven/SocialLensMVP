/**
 * Translator: the pipeline's `PipelineRead` → the UI's `LoadOutcome`, and the live `LoaderPort`
 * over the pipeline (spec §7). The only file in the UI that knows the pipeline's shapes.
 *
 * The pipeline reports what each module returned and judges nothing. The judgement the pages need
 * is made here, in `assembleRead`: which read is shown as a dashboard and which as "read failed".
 * Facts only; presenters own the words. Never throws.
 *
 * The real pipeline and auth's `getSession` are created in the app's entry point and passed to
 * createLoaderPort (dependency injection); nothing here imports another module at runtime.
 */
import type { Pipeline, PipelineIssue, PipelineRead, PipelineSession } from '../../pipeline/contract';
import type { LoaderPort, LoadOutcome } from '../ports/commands';
import type { Problem, ReadModel } from '../ports/read-model';
import { fromAdapterResult } from './adapters';
import { fromAnalytics } from './analytics';
import { appsFromRegistry } from './registry';

/** A problem the UI raises itself: no supplier message (presenters word it from the code). */
const uiProblem = (code: string, retryable: boolean): Problem => ({ severity: 'error', code, where: null, detail: '', retryable });

/**
 * A pipeline issue in UI terms. Analytics not running, however it happened, is the one code the
 * presenters look for to explain missing posting and engagement facts.
 */
function fromPipelineIssue(issue: PipelineIssue): Problem {
  const analysis = issue.code === 'analysis-unavailable' || issue.stage === 'organising' || issue.stage === 'calculating';
  return {
    severity: issue.severity,
    code: analysis ? 'analysis-failed' : issue.code,
    where: null,
    detail: issue.message,
    retryable: issue.retryable,
  };
}

/**
 * One read of one account, from what the pipeline's stages returned.
 *
 * `failed` when reading itself failed and left nothing to show (US-4.3): the adapters did not run,
 * their result is unusable (no account, or a different account), or there is a read error and
 * either the repository could not be listed or every collection SocialLens tried came back unknown.
 * Otherwise `done`, with whatever is missing labelled as such (US-4.4). Having nothing to count is
 * not a failure: an empty repository, or one with only apps SocialLens does not read, is a read.
 */
export function assembleRead(read: PipelineRead): LoadOutcome {
  const own = read.issues.map(fromPipelineIssue);
  if (read.adapters === null) {
    return { kind: 'failed', problem: own.find((p) => p.severity === 'error') ?? uiProblem('unexpected', true) };
  }

  const registry = read.registry ? appsFromRegistry(read.registry, read.did) : { apps: null, problems: [] };
  const translated = fromAdapterResult(read.adapters, { expectedDid: read.did, apps: registry.apps, endpoints: read.endpoints });
  if (translated.kind === 'unusable') return { kind: 'failed', problem: translated.problem };

  const { posting, engagement } = read.analytics ? fromAnalytics(read.analytics) : { posting: null, engagement: null };
  const readProblems = [...registry.problems, ...translated.facts.problems];
  const model: ReadModel = {
    ...translated.facts,
    posting,
    engagement,
    observations: null, // no supplier yet (gap G-4)
    problems: [...readProblems, ...own],
  };

  const firstError = readProblems.find((p) => p.severity === 'error');
  if (firstError && readingFailed(model)) return { kind: 'failed', problem: firstError };

  return { kind: 'done', model };
}

/** Evidence that the read itself failed, as opposed to there being nothing to count. */
function readingFailed(model: ReadModel): boolean {
  const tried = model.collections.filter((c) => c.count.reason !== 'not-read');
  const somethingRead = tried.some((c) => c.count.value !== null);
  if (somethingRead) return false;
  const listUnknown = model.collectionTotal.value === null;
  return listUnknown || tried.length > 0;
}

export interface LoaderPortDeps {
  pipeline: Pick<Pipeline, 'read'>;
  /** auth's `getSession`: the live session of a signed-in account, or null. */
  getSession(did: string): PipelineSession | null;
}

/** The live LoaderPort. Never rejects: a throwing dependency becomes a failure. */
export function createLoaderPort(deps: LoaderPortDeps): LoaderPort {
  return {
    async load(did, signal, onStep) {
      try {
        // Self-only: an account is read only through its own signed-in session.
        const session = deps.getSession(did);
        if (!session || session.info.did !== did) return { kind: 'failed', problem: uiProblem('session-expired', false) };

        const outcome = await deps.pipeline.read(session, {
          signal,
          onStep: (s) => onStep({ id: s.id, index: s.index, total: s.total }),
        });
        if (outcome.kind === 'cancelled' || signal.aborted) return { kind: 'cancelled' };
        return assembleRead(outcome.read);
      } catch {
        return signal.aborted ? { kind: 'cancelled' } : { kind: 'failed', problem: uiProblem('unexpected', true) };
      }
    },
  };
}
