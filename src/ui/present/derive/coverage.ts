/**
 * How much of the repository was read, shared by the Overview and Accounts pages so the sentence
 * reads the same on both (spec §5.2 rule 2).
 */
import type { CollectionFacts, Count, ReadModel } from '../../ports/read-model';
import { formatCount } from '../format';

export const LIST_UNREAD = 'The list of your records could not be read. Try "Read again" on the Accounts page.';
/** The repository's collection list was read and is empty. */
export const NO_RECORDS = 'There were no records to read.';

/** Collections exist, but every one belongs to an app SocialLens does not analyse. */
function noneAnalysed(total: Count, listed: number): string {
  // Never print fewer kinds than were actually listed, even if the total disagrees.
  const n = Math.max(total.value ?? 0, listed);
  const atLeast = total.status === 'partial' ? 'at least ' : '';
  return n === 1 && !atLeast
    ? 'Your repository has 1 kind of record, but SocialLens does not analyse it yet.'
    : `Your repository has ${atLeast}${formatCount(n)} kinds of records, but SocialLens does not analyse any of them yet.`;
}

/** Collections SocialLens tried to read (not the ones it deliberately skips). */
export function attemptedCollections(read: ReadModel): CollectionFacts[] {
  return read.collections.filter((c) => c.count.reason !== 'not-read');
}

/** "All 8 kinds of records were read completely." / "5 of 8 kinds …" / the list could not be read. */
export function coverageSentence(read: ReadModel): string {
  if (read.collectionTotal.value === null) return LIST_UNREAD;
  const tried = attemptedCollections(read);
  const complete = tried.filter((c) => c.count.status === 'complete').length;
  // "No collections found" and "collections found, none read" are different facts (PR #22 review).
  if (tried.length === 0) {
    const listed = read.collections.length;
    return read.collectionTotal.value === 0 && listed === 0 ? NO_RECORDS : noneAnalysed(read.collectionTotal, listed);
  }
  if (complete === tried.length) return `All ${tried.length} kind${tried.length === 1 ? '' : 's'} of records were read completely.`;
  return `${complete} of ${tried.length} kinds of records were read completely.`;
}
