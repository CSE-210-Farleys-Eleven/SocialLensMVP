/**
 * Glossary checks, ported from the archived src/ui/contract.test.ts (T17). The glossary is live:
 * the Activity and Engagement presenters take their labels from it, and the Engagement page lists
 * the metrics SocialLens does not show.
 */
import { describe, expect, it } from 'vitest';
import { lookupMetric, METRIC_DEFINITIONS, UNAVAILABLE_METRICS } from './glossary';

describe('glossary', () => {
  it('has unique ids', () => {
    const ids = [...METRIC_DEFINITIONS, ...UNAVAILABLE_METRICS].map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('defines every metric the Activity and Engagement pages label from it', () => {
    const ids = [
      'activity.posts',
      'activity.originals',
      'activity.replies',
      'activity.unknownReplyStatus',
      'activity.undatedPosts',
      'activity.dailyTimeline',
      ...['likes', 'reposts', 'replies', 'quotes'].flatMap((k) => [`engagement.${k}.total`, `engagement.${k}.average`]),
    ];
    for (const id of ids) expect(lookupMetric(id), id).toBeDefined();
  });

  it('US-6.6 never offers a score, rate or reach as a shown metric', () => {
    for (const d of METRIC_DEFINITIONS) expect(d.label.toLowerCase()).not.toMatch(/score|engagement rate|reach|impressions/);
  });

  it('US-8.2 explains every metric it does not show: why, and what it would take', () => {
    for (const m of UNAVAILABLE_METRICS) {
      expect(m.reason.length).toBeGreaterThan(10);
      expect(m.wouldRequire.length).toBeGreaterThan(3);
    }
  });
});
