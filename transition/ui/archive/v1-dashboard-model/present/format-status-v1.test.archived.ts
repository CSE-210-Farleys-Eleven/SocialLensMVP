// ARCHIVED 2026-11-29 (task T17) — NOT USED BY THE CURRENT VERSION of SocialLens.
// Not compiled, not tested, not exported. Kept for reference only; see README.md in
// transition/ui/archive/v1-dashboard-model/. The current contract is transition/ui/README.md.

import { describe, expect, it } from 'vitest';
import { statusTextFor } from './format-status-v1';

describe('statusTextFor', () => {
  it.each([
    [5, 'complete', ''],
    [0, 'complete', 'Observed zero'],
    [5, 'partial', 'Partial'],
    [0, 'partial', 'Partial'],
    [null, 'unknown', 'Unknown'],
    [null, 'not-available', 'Not available on this app'],
    [null, 'complete', 'Unknown'],
  ] as const)('%s %s -> "%s"', (value, status, expected) => {
    expect(statusTextFor(value, status)).toBe(expected);
  });
});
