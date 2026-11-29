/**
 * The blocks fact, shared by What's public (US-6.3) and the Overview highlight (US-5.2), so the two
 * pages can never disagree about it (spec §5.2 rule 2).
 */
import type { Count, ReadModel } from '../../ports/read-model';

export const BLOCK_COLLECTION = 'app.bsky.graph.block';

/** The block count of one read, or null when the repository has no block collection. */
export function blockCount(read: ReadModel): Count | null {
  return read.collections.find((c) => c.nsid === BLOCK_COLLECTION)?.count ?? null;
}

/** True when at least one record of a kind was read (a lower bound counts; unknown does not). */
export function hasRecords(count: Count | null): count is Count & { value: number } {
  return count !== null && (count.status === 'complete' || count.status === 'partial') && (count.value ?? 0) > 0;
}

/** True when at least one block record was read. */
export const hasPublicBlocks = hasRecords;

export const BLOCKS_WORDS = {
  heading: 'Your blocks are public',
  body: 'Anyone can list the accounts you have blocked. The Bluesky app does not show this list, but the records are public.',
  action: 'If you would rather keep this private, muting is an alternative: mutes are not stored in your public records.',
} as const;
