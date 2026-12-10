/**
 * Drift guard (compile time only, no runtime code).
 *
 * The auth, registry and analytics translators declare their own small input types: only the
 * fields the UI reads. That keeps the UI's needs explicit, but a supplier could change its
 * contract without this module noticing. Each line below fails the type check as soon as a
 * supplier's real output stops being acceptable as the translator's input.
 *
 * Limit: the check is one-way. It catches a field the UI reads being removed, renamed or retyped.
 * It does not catch a supplier adding a value to something the UI types loosely (a new issue code
 * where the UI says `string`): the UI then shows its generic wording for it.
 *
 * If a line here stops compiling: the supplier's contract changed. Update that one translator
 * (and its input type) to follow; nothing else in the UI should need to change.
 */
import type { AnalyticsResult } from '../../analytics/contract';
import type { AuthIssue, AuthService, AuthState } from '../../auth/contract';
import type { RegistrySummary } from '../../pipeline/contract';
import type { AccountsRegistryOutput } from '../../registry/contract';
import type { AnalyticsInput } from './analytics';
import type { AuthIssueInput, AuthServiceInput, AuthStateInput } from './auth';
import type { RegistryInput } from './registry';

/** Compiles only when `Supplied` can be used wherever `Needed` is expected. */
type Accepts<Needed, Supplied extends Needed> = Supplied;

export type SupplierDriftGuard = [
  Accepts<AuthStateInput, AuthState>,
  Accepts<AuthIssueInput, AuthIssue>,
  Accepts<AuthServiceInput, AuthService>,
  Accepts<RegistryInput, AccountsRegistryOutput>,
  Accepts<RegistryInput, RegistrySummary>,
  Accepts<AnalyticsInput, AnalyticsResult>,
];
