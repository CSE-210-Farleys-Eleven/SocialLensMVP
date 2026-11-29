/**
 * Presenter for the Engagement page (spec US-8, task T15). Pure: reads in scope → view model.
 * Replaces the old engagementSections mapper; every rule it had is kept (see engagement.test.ts for
 * the deliberate changes).
 *
 * Averages are computed here from total ÷ measured posts, never taken from a supplier, so they stay
 * correct when reads are combined (spec §5.3). Every number states its denominator (US-8.1).
 */
import type { Count, EngagementMetricFacts, EngagementMetricId, ReadModel } from '../ports/read-model';
import { missingPostingReason } from './derive/posting';
import { formatCount, formatMetricValue, formatUtcDateTime } from './format';
import { lookupMetric, UNAVAILABLE_METRICS } from './glossary';
import type { SectionHelp } from './view';
import { countWords, reasonWords } from './words';

export interface EngagementMetricView {
  id: EngagementMetricId;
  totalLabel: string;
  totalText: string;
  averageLabel: string;
  averageText: string;
  /** "" when complete; "Partial", "Unknown" or "Not available" otherwise. Applies to both numbers. */
  statusText: string;
  /** "312 likes ÷ 60 posts with a known count", or null when there is nothing to divide. */
  averageDetail: string | null;
  /** "3 of 50 posts read had a known like count", or null when there were no posts. */
  coverageText: string | null;
  reasonText: string | null;
}

export interface EngagementAccountView {
  did: string;
  heading: string;
  readAtText: string;
  received: {
    help: SectionHelp;
    /** false when analysis failed or has no supplier yet (US-5.3). */
    available: boolean;
    reasonText: string | null;
    metrics: EngagementMetricView[];
    notARateText: string;
  };
  notShown: { help: SectionHelp; rows: { label: string; reason: string; wouldRequire: string }[] };
}

export interface EngagementViewModel {
  title: string;
  intro: string;
  accounts: EngagementAccountView[];
}

const KINDS: readonly { id: EngagementMetricId; noun: string; counter: string }[] = [
  { id: 'likes', noun: 'likes', counter: 'like count' },
  { id: 'reposts', noun: 'reposts', counter: 'repost count' },
  { id: 'replies', noun: 'replies', counter: 'reply count' },
  { id: 'quotes', noun: 'quotes', counter: 'quote count' },
];

const NOT_A_RATE = 'These are averages per post, not an engagement rate: there is no view count to divide by.';

const RECEIVED_HELP: SectionHelp = {
  whatThisShows: 'Likes, reposts, replies and quotes your posts received, as counted when SocialLens read them.',
  info: 'These are public counters from the Bluesky index. A post whose counter could not be read is left out, never counted as zero.',
};
const NOT_SHOWN_HELP: SectionHelp = {
  whatThisShows: 'Numbers other tools show that SocialLens does not, and why.',
  info: 'SocialLens only shows what your public records can support honestly.',
};

const posts = (n: number) => (n === 1 ? '1 post' : `${formatCount(n)} posts`);
const label = (id: string) => lookupMetric(id)?.label ?? id;

export function presentEngagement(reads: readonly ReadModel[]): EngagementViewModel {
  return {
    title: 'Engagement',
    intro: 'How people reacted to your posts, with what each number is based on.',
    accounts: reads.map(accountView),
  };
}

function accountView(read: ReadModel): EngagementAccountView {
  const e = read.engagement;
  const notShown = {
    help: NOT_SHOWN_HELP,
    rows: UNAVAILABLE_METRICS.map((m) => ({ label: m.label, reason: m.reason, wouldRequire: m.wouldRequire })),
  };
  const base = { did: read.did, heading: read.subject.handle ?? 'Account without a handle', readAtText: `Read ${formatUtcDateTime(read.readAt)}` };

  if (e === null) {
    return {
      ...base,
      received: {
        help: RECEIVED_HELP,
        available: false,
        reasonText: reasonWords(missingPostingReason(read), null),
        metrics: KINDS.map((k) => ({
          id: k.id,
          totalLabel: label(`engagement.${k.id}.total`),
          totalText: 'Not available',
          averageLabel: label(`engagement.${k.id}.average`),
          averageText: 'Not available',
          statusText: 'Not available',
          averageDetail: null,
          coverageText: null,
          reasonText: null,
        })),
        notARateText: NOT_A_RATE,
      },
      notShown,
    };
  }

  return {
    ...base,
    received: {
      help: RECEIVED_HELP,
      available: true,
      reasonText: null,
      metrics: KINDS.map((k) => metricView(k, e.metrics[k.id], e.postsRead)),
      notARateText: NOT_A_RATE,
    },
    notShown,
  };
}

function metricView(kind: (typeof KINDS)[number], m: EngagementMetricFacts, postsRead: number | null): EngagementMetricView {
  const total: Count = m.total;
  const unknown = total.status === 'unknown' || total.status === 'not-available' || total.value === null;
  const measured = m.measuredPosts;
  // A confirmed empty account: nothing to divide, so the average is "No posts", never 0 or Unknown.
  const nothingToCompute = total.status === 'complete' && measured === 0;
  const words = countWords(total);

  const average = unknown || nothingToCompute ? null : total.value! / measured;
  const averageText = nothingToCompute ? 'No posts' : unknown ? 'Unknown' : formatMetricValue(average, total.status, false, 'decimal1');

  return {
    id: kind.id,
    totalLabel: label(`engagement.${kind.id}.total`),
    totalText: words.valueText,
    averageLabel: label(`engagement.${kind.id}.average`),
    averageText,
    statusText: words.statusText,
    averageDetail: unknown || nothingToCompute ? null : `${formatCount(total.value!)} ${kind.noun} ÷ ${posts(measured)} with a known count`,
    coverageText: nothingToCompute
      ? null
      : postsRead !== null
        ? `${formatCount(measured)} of ${posts(postsRead)} read had a known ${kind.counter}`
        : `${posts(measured)} had a known ${kind.counter}`,
    reasonText: total.status === 'complete' ? null : reasonWords(total.reason, total.value),
  };
}
