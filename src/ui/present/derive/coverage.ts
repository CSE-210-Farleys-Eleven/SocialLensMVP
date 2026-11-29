/**
 * How much of the repository was read, shared by the Overview and Accounts pages so the sentence
 * reads the same on both (spec §5.2 rule 2).
 */
import type { CollectionFacts, ReadModel } from '../../ports/read-model';

export const LIST_UNREAD = 'The list of your records could not be read. Try "Read again" on the Accounts page.';

/** Collections SocialLens tried to read (not the ones it deliberately skips). */
export function attemptedCollections(read: ReadModel): CollectionFacts[] {
  return read.collections.filter((c) => c.count.reason !== 'not-read');
}

/** "All 8 kinds of records were read completely." / "5 of 8 kinds …" / the list could not be read. */
export function coverageSentence(read: ReadModel): string {
  if (read.collectionTotal.value === null) return LIST_UNREAD;
  const tried = attemptedCollections(read);
  const complete = tried.filter((c) => c.count.status === 'complete').length;
  if (tried.length === 0) return 'There were no records to read.';
  if (complete === tried.length) return `All ${tried.length} kind${tried.length === 1 ? '' : 's'} of records were read completely.`;
  return `${complete} of ${tried.length} kinds of records were read completely.`;
}
