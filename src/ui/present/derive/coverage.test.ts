import { describe, expect, it } from 'vitest';
import type { CollectionFacts, Count, ReadModel } from '../../ports/read-model';
import { SAMPLE_READS } from '../../samples/read-models';
import { coverageSentence, LIST_UNREAD, NO_RECORDS } from './coverage';

const base = SAMPLE_READS.find((s) => s.id === 'complete')!.reads[0]!;

const notRead = (nsid: string): CollectionFacts => ({
  nsid,
  appId: nsid.split('.').slice(0, 2).join('.'),
  appName: null,
  analysed: false,
  count: { value: null, status: 'not-available', reason: 'not-read' },
});

function read(collectionTotal: Count, collections: CollectionFacts[]): ReadModel {
  return { ...base, collectionTotal, collections };
}

describe('coverageSentence', () => {
  it('no collections found: says the repository has no records', () => {
    expect(coverageSentence(read({ value: 0, status: 'complete', reason: null }, []))).toBe(NO_RECORDS);
  });

  it('collections found, none read: does not claim the account is empty (review: ex188, Dec 9)', () => {
    const text = coverageSentence(
      read({ value: 2, status: 'complete', reason: null }, [notRead('com.whtwnd.blog.entry'), notRead('sh.tangled.repo')]),
    );
    expect(text).toBe('Your repository has 2 kinds of records, but SocialLens does not analyse any of them yet.');
    expect(text).not.toBe(NO_RECORDS);
  });

  it('one kind found, none read: singular wording', () => {
    expect(coverageSentence(read({ value: 1, status: 'complete', reason: null }, [notRead('sh.tangled.repo')]))).toBe(
      'Your repository has 1 kind of record, but SocialLens does not analyse it yet.',
    );
  });

  it('a partly listed repository gives a lower bound, not an exact count', () => {
    expect(coverageSentence(read({ value: 3, status: 'partial', reason: 'read-error' }, [notRead('sh.tangled.repo')]))).toBe(
      'Your repository has at least 3 kinds of records, but SocialLens does not analyse any of them yet.',
    );
  });

  it('a total that disagrees with the listed collections never prints "0 kinds"', () => {
    expect(coverageSentence(read({ value: 0, status: 'complete', reason: null }, [notRead('sh.tangled.repo'), notRead('a.b.c')]))).toBe(
      'Your repository has 2 kinds of records, but SocialLens does not analyse any of them yet.',
    );
  });

  it('an unreadable list still says so', () => {
    expect(coverageSentence(read({ value: null, status: 'unknown', reason: 'read-error' }, []))).toBe(LIST_UNREAD);
  });

  it('keeps the "All N" and "k of N" sentences that PR #27 asserts', () => {
    const sentence = (id: string) => coverageSentence(SAMPLE_READS.find((s) => s.id === id)!.reads[0]!);
    expect(sentence('complete')).toBe('All 8 kinds of records were read completely.');
    expect(sentence('partial')).toBe('5 of 8 kinds of records were read completely.');
    expect(sentence('empty')).toBe('All 5 kinds of records were read completely.');
  });
});
