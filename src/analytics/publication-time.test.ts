import { describe, expect, it } from 'vitest';
import type { AnalyticsInput } from './contract';
import { analyze } from './index';

function snapshot(createdAt: string): AnalyticsInput {
  return {
    fetchedAt: '2026-12-05T12:00:00Z',
    posts: [{
      createdAt, isReply: true,
      engagement: { likeCount: 3, replyCount: 2, repostCount: 1, quoteCount: 0 },
    }],
    coverage: [
      { source: 'fixtures', collection: 'app.bsky.feed.post', fetched: 1, complete: true },
      { source: 'fixtures', collection: 'engagement', fetched: 1, complete: true },
    ],
  };
}

describe('publication time UTC year bounds', () => {
  it.each([
    '9999-12-31T23:00:00-05:00',
    '0000-01-01T00:00:00+00:01',
    '9999-12-31T24:00:00Z',
  ])('counts %s as undated without losing its post or engagement', (createdAt) => {
    const input = snapshot(createdAt);
    const original = structuredClone(input);
    const result = analyze(input);

    expect(result.activity).toEqual({
      status: 'complete', postCount: 1, originals: 0, replies: 1,
      unknownReplyStatus: 0, undatedPosts: 1, byUtcDay: [],
    });
    expect(result.engagement).toEqual({
      likeCount: { status: 'complete', total: 3, average: 3, measuredPosts: 1 },
      replyCount: { status: 'complete', total: 2, average: 2, measuredPosts: 1 },
      repostCount: { status: 'complete', total: 1, average: 1, measuredPosts: 1 },
      quoteCount: { status: 'complete', total: 0, average: 0, measuredPosts: 1 },
    });
    expect(input).toEqual(original);
  });

  it.each([
    { createdAt: '0000-01-01T00:00:00Z', date: '0000-01-01' },
    { createdAt: '0000-01-01T01:00:00+01:00', date: '0000-01-01' },
    { createdAt: '9999-12-31T23:59:59.999Z', date: '9999-12-31' },
    { createdAt: '9999-12-31T22:59:59.999-01:00', date: '9999-12-31' },
    { createdAt: '2026-01-01T00:30:00+01:00', date: '2025-12-31' },
    { createdAt: '2024-02-29T23:15:00-02:00', date: '2024-03-01' },
  ])('keeps $createdAt in the valid UTC bucket $date', ({ createdAt, date }) => {
    const result = analyze(snapshot(createdAt));

    expect(result.activity.undatedPosts).toBe(0);
    expect(result.activity.byUtcDay).toEqual([{ date, postCount: 1 }]);
  });
});
