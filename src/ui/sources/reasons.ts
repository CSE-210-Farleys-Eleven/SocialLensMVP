/**
 * Shared by the translators: a read's coverage reason (as the adapters report it, and as analytics
 * copies it) in the UI's reason codes. One mapping, so a capped read reads the same on every page.
 */
import type { ReasonCode } from '../ports/read-model';

/** The coverage reasons suppliers report (adapters `CoverageReason`). */
export type CoverageReasonInput = 'record-cap' | 'error' | 'aborted' | 'not-indexed';

const REASONS: Record<CoverageReasonInput, ReasonCode> = {
  'record-cap': 'record-cap',
  error: 'read-error',
  aborted: 'cancelled',
  'not-indexed': 'not-indexed',
};

/** An incomplete read with no reason given is treated as a read error. */
export function reasonFromCoverage(reason: CoverageReasonInput | undefined): ReasonCode {
  return reason ? REASONS[reason] : 'read-error';
}

/** The reason of the first incomplete coverage entry, or null when every entry is complete. */
export function firstIncompleteReason(entries: readonly { complete: boolean; reason?: CoverageReasonInput }[]): ReasonCode | null {
  const incomplete = entries.find((e) => !e.complete);
  return incomplete ? reasonFromCoverage(incomplete.reason) : null;
}
