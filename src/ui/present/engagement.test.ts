/**
 * Engagement presenter (spec US-8, task T15). Ports every assertion of the old engagementSections
 * tests (13, before T15) to the ReadModel. Deliberate changes are marked "REPLACED":
 *   - a confirmed empty total reads "None" (US-11.1), not "0" + "Observed zero";
 *   - a missing analysis reads "Not available" with its reason (US-5.3), not "Unknown";
 *   - partial reasons use the shared reason words, not the old coverage sentence.
 */
import { describe, expect, it } from 'vitest';
import type { EngagementFacts, EngagementMetricFacts, ReadModel } from '../ports/read-model';
import { SAMPLE_READS } from '../samples/read-models';
import { presentEngagement, type EngagementAccountView } from './engagement';
import { lookupMetric, UNAVAILABLE_METRICS } from './glossary';
import { findJargon, plainTexts } from './jargon';

const sample = (id: string) => SAMPLE_READS.find((s) => s.id === id)!.reads;
const one = (id: string): EngagementAccountView => presentEngagement(sample(id)).accounts[0]!;
const metric = (v: EngagementAccountView, id: string) => v.received.metrics.find((m) => m.id === id)!;
const KEYS = ['likes', 'reposts', 'replies', 'quotes'] as const;
const base = sample('complete')[0]!;

/** The complete read with its like counter replaced. */
function withLikes(likes: EngagementMetricFacts, postsRead: number | null = base.engagement!.postsRead): ReadModel {
  const e = base.engagement!;
  const engagement: EngagementFacts = { postsRead, metrics: { ...e.metrics, likes } };
  return { ...base, engagement };
}
const likesOf = (read: ReadModel) => metric(presentEngagement([read]).accounts[0]!, 'likes');

describe('Engagement received (US-8.1, ported)', () => {
  it('US-8.1 shows total and per-post average for likes, reposts, replies and quotes, labelled from the glossary', () => {
    const v = one('complete');
    expect(v.received.metrics.map((m) => m.id)).toEqual([...KEYS]);
    for (const m of v.received.metrics) {
      expect(m.totalLabel).toBe(lookupMetric(`engagement.${m.id}.total`)!.label);
      expect(m.averageLabel).toBe(lookupMetric(`engagement.${m.id}.average`)!.label);
    }
  });

  it('US-8.1 complete read: totals as integers, averages to one decimal, each with its denominator', () => {
    const m = metric(one('complete'), 'likes');
    expect(m).toMatchObject({
      totalText: '312',
      averageText: (312 / 60).toFixed(1),
      averageDetail: '312 likes ÷ 60 posts with a known count',
      coverageText: '60 of 60 posts read had a known like count',
      statusText: '',
      reasonText: null,
    });
  });

  it('US-8.1 says how many of the posts read had a known count, also when some were missing', () => {
    expect(likesOf(withLikes({ total: { value: 9, status: 'partial', reason: 'not-indexed' }, measuredPosts: 3 }, 50)).coverageText).toBe(
      '3 of 50 posts read had a known like count',
    );
  });

  it('US-8.1 the average divides by posts with a known count, not by all posts read', () => {
    const m = likesOf(withLikes({ total: { value: 9, status: 'partial', reason: 'not-indexed' }, measuredPosts: 3 }, 50));
    expect([m.averageText, m.averageDetail]).toEqual(['3.0', '9 likes ÷ 3 posts with a known count']); // not 9 ÷ 50 = 0.2
  });

  it('US-8.1 an unknown counter still says how many posts were read', () => {
    expect(metric(one('partial'), 'quotes').coverageText).toBe('0 of 1,000 posts read had a known quote count');
  });

  it('US-8.1 without a known post total it states only the measured posts', () => {
    expect(likesOf(withLikes({ total: { value: 2, status: 'partial', reason: 'not-indexed' }, measuredPosts: 1 }, null)).coverageText).toBe(
      '1 post had a known like count',
    );
  });

  it('US-11.1 PR #20 example: one measured zero + one missing -> partial, "At least 0", average 0.0 over 1 post', () => {
    const m = likesOf(withLikes({ total: { value: 0, status: 'partial', reason: 'read-error' }, measuredPosts: 1 }, 2));
    expect(m).toMatchObject({
      totalText: 'At least 0',
      statusText: 'Partial',
      averageText: '0.0',
      averageDetail: '0 likes ÷ 1 post with a known count',
      // REPLACED: the shared reason words, not the old "failed part-way" coverage sentence.
      reasonText: 'This could not be read. Try "Read again" on the Accounts page.',
    });
  });

  it('US-11.1 an unknown counter reads "Unknown" for total and average, never 0, and says why', () => {
    const m = metric(one('partial'), 'quotes');
    expect([m.totalText, m.averageText, m.statusText]).toEqual(['Unknown', 'Unknown', 'Unknown']);
    expect(m.reasonText).toBe('The public Bluesky index did not report this. This is often temporary.');
  });

  it('US-14.4 a partial counter without a reason still explains itself', () => {
    expect(likesOf(withLikes({ total: { value: 5, status: 'partial', reason: null }, measuredPosts: 1 })).reasonText).toBe(
      'SocialLens could not read all of this. Try "Read again" on the Accounts page.',
    );
  });

  it('REPLACED (US-11.1): a confirmed empty account reads "None" for totals and "No posts" for averages', () => {
    for (const m of one('empty').received.metrics) {
      expect([m.totalText, m.averageText, m.statusText, m.coverageText]).toEqual(['None', 'No posts', '', null]);
    }
  });
});

describe('Engagement: what it is not (US-8.2, ported)', () => {
  it('US-8.2 says this is not an engagement rate', () => {
    expect(one('complete').received.notARateText).toBe('These are averages per post, not an engagement rate: there is no view count to divide by.');
  });

  it('US-8.2 lists every metric SocialLens does not show, with why and what it would take', () => {
    const rows = one('complete').notShown.rows;
    expect(rows).toEqual(UNAVAILABLE_METRICS.map((m) => ({ label: m.label, reason: m.reason, wouldRequire: m.wouldRequire })));
    expect(JSON.stringify(rows)).not.toMatch(/href/);
  });

  it('REPLACED (US-5.3): without analysis every value reads "Not available" with its reason, and the not-shown list still shows', () => {
    const work = presentEngagement(sample('two-accounts')).accounts[1]!;
    expect(work.received.available).toBe(false);
    expect(work.received.reasonText).toBe('The calculation did not finish. Try "Read again" on the Accounts page.');
    for (const m of work.received.metrics) expect([m.totalText, m.averageText]).toEqual(['Not available', 'Not available']);
    expect(work.received.metrics).toHaveLength(4);
    expect(work.notShown.rows).toHaveLength(UNAVAILABLE_METRICS.length);
  });
});

describe('Engagement: page-wide rules', () => {
  const all = () => SAMPLE_READS.map((s) => presentEngagement(s.reads));

  it('US-13.3 one section per account in scope', () => {
    expect(presentEngagement(sample('two-accounts')).accounts.map((a) => a.heading)).toEqual(['alex.fixture.test', 'alex-work.fixture.test']);
  });

  it('US-14.2 sections say what they show; US-14.3 no jargon', () => {
    for (const vm of all()) {
      for (const a of vm.accounts) for (const h of [a.received.help, a.notShown.help]) expect(h.whatThisShows && h.info).toBeTruthy();
      expect(findJargon(plainTexts(vm))).toEqual([]);
    }
  });

  it('US-6.6 no score words outside the "not shown" list (which exists to say they are not shown)', () => {
    for (const vm of all()) {
      const shown = vm.accounts.map((a) => ({ ...a, notShown: null }));
      expect(JSON.stringify({ ...vm, accounts: shown })).not.toMatch(/\b(score|grade|rating|risk)/i);
    }
  });

  it('the view model is plain JSON', () => {
    for (const vm of all()) expect(JSON.parse(JSON.stringify(vm))).toEqual(vm);
  });
});
