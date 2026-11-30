/**
 * Wrapper around auth (spec §7, task T23): auth's state and service → the UI's SessionPort.
 *
 * Auth is not on `main` yet (PR #23). The input types below list only what the UI uses, written
 * from PR #23 @ 0dc1ab9 (`src/auth/contract.ts`). When auth merges, replace them with
 *   import type { AuthState as AuthStateInput, AuthIssue as AuthIssueInput, AuthService as AuthServiceInput } from '../../auth/contract';
 * and let TypeScript show any mismatch in this file. The real service is created in the composition
 * root and passed to createSessionPort (dependency injection); nothing here imports auth at runtime.
 */
import type { SessionPort, SessionSnapshot } from '../ports/commands';
import type { Problem } from '../ports/read-model';

export interface AuthIssueInput {
  source: 'auth';
  code: string;
  severity: 'info' | 'warning' | 'error';
  message: string;
  retryable: boolean;
  did?: string;
}

export interface AuthStateInput {
  status: 'signed-out' | 'signed-in';
  accounts: { did: string; handle: string }[];
  activeDid: string | null;
  issues: AuthIssueInput[];
}

/** The methods of auth's AuthService that the UI calls. */
export interface AuthServiceInput {
  init(): Promise<AuthStateInput>;
  signIn(handleOrDid: string): Promise<AuthIssueInput | null>;
  setActive(did: string): AuthStateInput;
  signOut(did: string): Promise<AuthStateInput>;
  subscribe(listener: (state: AuthStateInput) => void): () => void;
}

const problemFrom = (i: AuthIssueInput): Problem => ({
  severity: i.severity,
  code: i.code,
  where: null,
  detail: i.message,
  retryable: i.retryable,
});

/** A problem the wrapper raises itself when the service misbehaves (presenters word it from the code). */
const UNEXPECTED: Problem = { severity: 'error', code: 'unexpected', where: null, detail: '', retryable: true };

export function snapshotFromAuth(state: AuthStateInput): SessionSnapshot {
  const accounts = state.accounts.map((a) => ({ did: a.did, handle: a.handle }));
  const problems = state.issues.map(problemFrom);
  // Live sign-in cannot work when the browser blocks the storage the OAuth client needs (US-2.4).
  const unavailable = accounts.length === 0 && state.issues.some((i) => i.code === 'storage-unavailable');
  const activeDid = accounts.some((a) => a.did === state.activeDid) ? state.activeDid : (accounts[0]?.did ?? null);
  return {
    status: unavailable ? 'unavailable' : accounts.length > 0 ? 'signed-in' : 'signed-out',
    accounts,
    activeDid,
    problems,
  };
}

/** The live SessionPort over auth's service. Never rejects: a throwing service becomes a problem. */
export function createSessionPort(service: AuthServiceInput): SessionPort {
  return {
    async start() {
      try {
        return snapshotFromAuth(await service.init());
      } catch {
        return { status: 'unavailable', accounts: [], activeDid: null, problems: [UNEXPECTED] };
      }
    },
    async signIn(handle) {
      try {
        const issue = await service.signIn(handle);
        return issue ? problemFrom(issue) : null;
      } catch {
        return UNEXPECTED;
      }
    },
    switchTo: (did) => snapshotFromAuth(service.setActive(did)),
    async signOut(did) {
      return snapshotFromAuth(await service.signOut(did));
    },
    subscribe: (listener) => service.subscribe((state) => listener(snapshotFromAuth(state))),
  };
}
