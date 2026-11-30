/**
 * Why posting facts are missing, shared by the Overview (US-5.3) and Activity pages so both give the
 * same reason (spec §5.2 rule 2).
 */
import type { ReadModel, ReasonCode } from '../../ports/read-model';

/** 'analysis-failed' when the read reports it; otherwise no module supplied posting facts yet. */
export function missingPostingReason(read: ReadModel): Extract<ReasonCode, 'analysis-failed' | 'no-supplier'> {
  return read.problems.some((p) => p.code === 'analysis-failed') ? 'analysis-failed' : 'no-supplier';
}
