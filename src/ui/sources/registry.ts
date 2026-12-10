/**
 * Wrapper around the registry (spec §7, task T24): `AccountsRegistryOutput` → the apps of one
 * account in UI terms (`AppInfo[]`), which the adapters translator uses for app names (US-6.4).
 *
 * The registry is not on `main` yet (PR #21). `RegistryInput` lists only the fields the UI reads,
 * written from PR #21 @ cb667aa (`src/registry/contract.ts`). When the registry merges, replace it with
 *   import type { AccountsRegistryOutput as RegistryInput } from '../../registry/contract';
 * and let TypeScript show any mismatch in this file. Nothing else in the UI changes.
 */
import type { AppInfo, Problem } from '../ports/read-model';

export interface RegistryInput {
  accounts: { did: string; apps: { id: string; name: string; supported: boolean; collections: string[] }[] }[];
  issues: { source: 'registry'; code: string; severity: 'info' | 'warning' | 'error'; message: string; retryable: boolean; collection?: string }[];
  /** True iff the signed-in repo was listed and there is no error issue. */
  complete: boolean;
}

/**
 * The apps of `did`, or null when they are unknown: the account is not in the output (self-only),
 * or its repository could not be listed. A listed repository with no apps is a confirmed `[]`.
 */
export function appsFromRegistry(output: RegistryInput, did: string): { apps: AppInfo[] | null; problems: Problem[] } {
  const problems: Problem[] = output.issues.map((i) => ({
    severity: i.severity,
    code: i.code,
    where: i.collection ?? null,
    detail: i.message,
    retryable: i.retryable,
  }));
  const account = output.accounts.find((a) => a.did === did);
  if (!account || (account.apps.length === 0 && !output.complete)) return { apps: null, problems };
  return {
    apps: account.apps.map((a) => ({ appId: a.id, appName: a.name, analysed: a.supported, collections: [...a.collections] })),
    problems,
  };
}
