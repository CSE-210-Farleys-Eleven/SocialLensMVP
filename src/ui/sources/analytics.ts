/**
 * Wrapper around analytics (spec §7, task T24): `AnalyticsResult` → the read model's posting and
 * engagement facts. Facts only; presenters own the words and compute averages.
 *
 * Analytics is not on `main` yet (PR #20). `AnalyticsInput` lists only the fields the UI reads,
 * written from PR #20 @ a49eda8 (`src/analytics/contract.ts`). When analytics merges, replace it with
 *   import type { AnalyticsResult as AnalyticsInput } from '../../analytics/contract';
 * and let TypeScript show any mismatch in this file. Nothing else in the UI changes.
 */
import type { Count, EngagementFacts, EngagementMetricId, ReadModel } from '../ports/read-model';
import { firstIncompleteReason, type CoverageReasonInput } from './reasons';

type CoverageStatusInput = 'complete' | 'partial' | 'unknown';
type CoverageEntryInput = { source: string; collection: string; fetched: number; complete: boolean; reason?: CoverageReasonInput };
type EngagementMetricInput = { status: CoverageStatusInput; total: number | null; average: number | null; measuredPosts: number };

export interface AnalyticsInput {
  fetchedAt: string;
  activity: {
    status: CoverageStatusInput;
    postCount: number | null;
    originals: number;
    replies: number;
    unknownReplyStatus: number;
    undatedPosts: number;
    byUtcDay: { date: string; postCount: number }[];
  };
  engagement: Record<'likeCount' | 'repostCount' | 'replyCount' | 'quoteCount', EngagementMetricInput>;
  coverage: { posts: CoverageEntryInput[]; engagement: CoverageEntryInput[] };
}

const METRICS: readonly [EngagementMetricId, keyof AnalyticsInput['engagement']][] = [
  ['likes', 'likeCount'],
  ['reposts', 'repostCount'],
  ['replies', 'replyCount'],
  ['quotes', 'quoteCount'],
];

export function fromAnalytics(result: AnalyticsInput): Pick<ReadModel, 'posting' | 'engagement'> {
  const a = result.activity;
  const postsReason = firstIncompleteReason(result.coverage.posts);
  const posts: Count =
    a.status === 'unknown' || a.postCount === null
      ? { value: null, status: 'unknown', reason: postsReason ?? 'not-checked' }
      : { value: a.postCount, status: a.status, reason: a.status === 'complete' ? null : (postsReason ?? 'read-error') };

  // A counter can be partial even when the engagement read finished: some posts had no public count.
  const engagementReason = firstIncompleteReason(result.coverage.engagement) ?? 'not-indexed';
  const metrics = {} as EngagementFacts['metrics'];
  for (const [id, key] of METRICS) {
    const m = result.engagement[key];
    const total: Count =
      m.status === 'unknown' || m.total === null
        ? { value: null, status: 'unknown', reason: engagementReason }
        : { value: m.total, status: m.status, reason: m.status === 'complete' ? null : engagementReason };
    metrics[id] = { total, measuredPosts: m.measuredPosts };
  }

  return {
    posting: {
      posts,
      originals: a.originals,
      replies: a.replies,
      unknownReplyStatus: a.unknownReplyStatus,
      undated: a.undatedPosts,
      byUtcDay: a.byUtcDay.map((d) => ({ date: d.date, posts: d.postCount })),
    },
    engagement: { postsRead: posts.value, metrics },
  };
}
