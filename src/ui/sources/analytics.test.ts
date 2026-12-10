import { describe, expect, it } from 'vitest';
import { fromAnalytics, type AnalyticsInput } from './analytics';

/** An AnalyticsResult in the shape of analytics PR #20 @ a49eda8 (only the fields the UI reads). */
function result(over: Partial<AnalyticsInput> = {}): AnalyticsInput {
  const metric = (total: number | null, measured: number) => ({ status: 'complete' as const, total, average: total === null || measured === 0 ? null : total / measured, measuredPosts: measured });
  return {
    fetchedAt: '2026-11-10T20:30:00.000Z',
    activity: {
      status: 'complete',
      postCount: 5,
      originals: 4,
      replies: 1,
      unknownReplyStatus: 0,
      undatedPosts: 0,
      byUtcDay: [
        { date: '2026-11-08', postCount: 2 },
        { date: '2026-11-09', postCount: 3 },
      ],
    },
    engagement: { likeCount: metric(12, 5), repostCount: metric(1, 5), replyCount: metric(0, 5), quoteCount: metric(2, 5) },
    coverage: {
      posts: [{ source: 'atproto', collection: 'app.bsky.feed.post', fetched: 5, complete: true }],
      engagement: [{ source: 'bluesky', collection: 'engagement', fetched: 5, complete: true }],
    },
    ...over,
  };
}

describe('fromAnalytics: posting facts (US-7)', () => {
  it('US-7.1 maps a complete activity summary, days included', () => {
    expect(fromAnalytics(result()).posting).toEqual({
      posts: { value: 5, status: 'complete', reason: null },
      originals: 4,
      replies: 1,
      unknownReplyStatus: 0,
      undated: 0,
      byUtcDay: [
        { date: '2026-11-08', posts: 2 },
        { date: '2026-11-09', posts: 3 },
      ],
    });
  });

  it('US-7.2 a partial post read takes its reason from the post coverage (record limit)', () => {
    const r = result({
      activity: { ...result().activity, status: 'partial', postCount: 1000 },
      coverage: { ...result().coverage, posts: [{ source: 'atproto', collection: 'app.bsky.feed.post', fetched: 1000, complete: false, reason: 'record-cap' }] },
    });
    expect(fromAnalytics(r).posting!.posts).toEqual({ value: 1000, status: 'partial', reason: 'record-cap' });
  });

  it('US-11.1 an unknown post count is unknown, never 0, with a reason', () => {
    const r = result({
      activity: { ...result().activity, status: 'unknown', postCount: null, originals: 0, replies: 0, byUtcDay: [] },
      coverage: { ...result().coverage, posts: [{ source: 'atproto', collection: 'app.bsky.feed.post', fetched: 0, complete: false, reason: 'error' }] },
    });
    expect(fromAnalytics(r).posting!.posts).toEqual({ value: null, status: 'unknown', reason: 'read-error' });
  });

  it('an unknown count with no coverage reason says it could not be checked', () => {
    const r = result({ activity: { ...result().activity, status: 'unknown', postCount: null }, coverage: { posts: [], engagement: [] } });
    expect(fromAnalytics(r).posting!.posts).toEqual({ value: null, status: 'unknown', reason: 'not-checked' });
  });
});

describe('fromAnalytics: engagement facts (US-8.1)', () => {
  it('US-8.1 keeps totals and denominators only (averages are computed by presenters), with the posts read', () => {
    const e = fromAnalytics(result()).engagement!;
    expect(e.postsRead).toBe(5);
    expect(e.metrics.likes).toEqual({ total: { value: 12, status: 'complete', reason: null }, measuredPosts: 5 });
    expect(Object.keys(e.metrics)).toEqual(['likes', 'reposts', 'replies', 'quotes']);
    expect(JSON.stringify(e)).not.toMatch(/average/);
  });

  it('US-8.1 a partial counter takes its reason from the engagement coverage when that read failed', () => {
    const r = result({
      engagement: { ...result().engagement, likeCount: { status: 'partial', total: 7, average: 7, measuredPosts: 1 } },
      coverage: { ...result().coverage, engagement: [{ source: 'bluesky', collection: 'engagement', fetched: 1, complete: false, reason: 'error' }] },
    });
    expect(fromAnalytics(r).engagement!.metrics.likes.total).toEqual({ value: 7, status: 'partial', reason: 'read-error' });
  });

  it('US-8.1 a counter partial only because some posts had no public count is "not indexed"', () => {
    const r = result({ engagement: { ...result().engagement, quoteCount: { status: 'partial', total: 2, average: 1, measuredPosts: 2 } } });
    expect(fromAnalytics(r).engagement!.metrics.quotes.total).toEqual({ value: 2, status: 'partial', reason: 'not-indexed' });
  });

  it('US-11.1 an unknown counter is unknown, never 0', () => {
    const r = result({ engagement: { ...result().engagement, quoteCount: { status: 'unknown', total: null, average: null, measuredPosts: 0 } } });
    expect(fromAnalytics(r).engagement!.metrics.quotes.total).toEqual({ value: null, status: 'unknown', reason: 'not-indexed' });
  });

  it('posts read is unknown when the post count is unknown', () => {
    const r = result({ activity: { ...result().activity, status: 'unknown', postCount: null } });
    expect(fromAnalytics(r).engagement!.postsRead).toBeNull();
  });

  it('the facts are plain JSON', () => {
    const f = fromAnalytics(result());
    expect(JSON.parse(JSON.stringify(f))).toEqual(f);
  });
});
