// ARCHIVED 2026-11-29 (task T17) — NOT USED BY THE CURRENT VERSION of SocialLens.
// Not compiled, not tested, not exported. Kept for reference only; see README.md in
// transition/ui/archive/v1-dashboard-model/. The current contract is transition/ui/README.md.

import type { MetricStatus } from '../contract';

export const STATUS_TEXT = {
  observedZero: 'Observed zero',
  partial: 'Partial',
  unknown: 'Unknown',
  notAvailable: 'Not available on this app',
} as const;

/** The label printed next to a value: "" for an ordinary complete value. */
export function statusTextFor(value: number | null, status: MetricStatus): string {
  if (status === 'not-available') return STATUS_TEXT.notAvailable;
  if (status === 'unknown' || value === null || !Number.isFinite(value)) return STATUS_TEXT.unknown;
  if (status === 'partial') return STATUS_TEXT.partial;
  return value === 0 ? STATUS_TEXT.observedZero : '';
}
