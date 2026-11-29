/**
 * Presenter for the Activity page (spec US-7, task T14a). Pure: reads in scope → view model.
 * Replaces the old activity-summary and timeline mappers; every rule they had is kept (see
 * activity.test.ts for the two deliberate changes), plus the G-6 gap rule.
 *
 * Timeline rule: one point per UTC day, from the first post day (or the start of the cap) to the
 * read day. A day with no dated post is a confirmed zero only when the post read was complete AND
 * every post had a usable date; otherwise it is unknown (null), never 0.
 */
import type { Count, PostingFacts, ReadModel, Status } from '../ports/read-model';
import { missingPostingReason } from './derive/posting';
import { formatCount, formatUtcDateTime, UNKNOWN_TEXT } from './format';
import { lookupMetric } from './glossary';
import type { SectionHelp } from './view';
import { countWords, reasonWords } from './words';

export interface ActivitySummaryRow {
  /** Glossary id, e.g. "activity.posts". */
  id: string;
  label: string;
  valueText: string;
  statusText: string;
  note: string | null;
}

export interface TimelinePoint {
  /** YYYY-MM-DD (UTC); also the label. */
  date: string;
  /** null = unknown: draw no bar. */
  value: number | null;
  /** The table cell: "3", "0" or "Unknown". */
  valueText: string;
}

export interface ActivityTimelineView {
  help: SectionHelp;
  title: string;
  labelHeader: string;
  valueHeader: string;
  status: Status;
  statusText: string;
  points: TimelinePoint[];
  /** Indices of the points that get an axis label. */
  axisLabels: number[];
  /** Shown instead of the chart when there are no points. */
  emptyText: string | null;
  notes: string[];
}

export interface ActivityAccountView {
  did: string;
  heading: string;
  readAtText: string;
  summary: { help: SectionHelp; available: boolean; reasonText: string | null; rows: ActivitySummaryRow[] };
  timeline: ActivityTimelineView;
}

export interface ActivityViewModel {
  title: string;
  intro: string;
  accounts: ActivityAccountView[];
}

/** Days shown at most; older posts are counted in a note instead of drawn. */
export const TIMELINE_MAX_DAYS = 365;
const MAX_LABELLED = 12;
const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const SUMMARY_HELP: SectionHelp = {
  whatThisShows: 'How many posts and replies SocialLens read from your account.',
  info: 'Counted from the posts in your public repository. A reply is a post that answers someone else’s post.',
};
const TIMELINE_HELP: SectionHelp = {
  whatThisShows: 'Your posts and replies per day.',
  info: 'Each bar is one day in UTC. Only posts with a usable date are drawn. The same numbers are in the table.',
};

const GAP_NOTE = 'Only dated posts that were read are shown; a gap is not proof of inactivity.';
const PARTIAL_GAP_NOTE =
  'The read was incomplete, so days with no posts read are shown as unknown, not zero. Counts on other days may be incomplete too.';
const UNDATED_GAP_NOTE = 'Some posts have no usable date, so days without dated posts are shown as unknown, not zero.';

/** Which points get an axis label: all up to 12, otherwise first, middle and last. */
export function axisLabelIndices(count: number): number[] {
  if (count <= MAX_LABELLED) return Array.from({ length: count }, (_, i) => i);
  return [0, Math.floor((count - 1) / 2), count - 1];
}

export function presentActivity(reads: readonly ReadModel[], maxDays = TIMELINE_MAX_DAYS): ActivityViewModel {
  return {
    title: 'Activity',
    intro: 'When you posted, from the posts SocialLens read. Times are UTC.',
    accounts: reads.map((read) => ({
      did: read.did,
      heading: read.subject.handle ?? 'Account without a handle',
      readAtText: `Read ${formatUtcDateTime(read.readAt)}`,
      summary: summaryView(read),
      timeline: timelineView(read, maxDays),
    })),
  };
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

const ROWS: readonly { id: string; pick: (p: PostingFacts) => number; note: string | null }[] = [
  { id: 'activity.posts', pick: (p) => p.posts.value ?? 0, note: 'Includes replies.' },
  { id: 'activity.originals', pick: (p) => p.originals, note: null },
  { id: 'activity.replies', pick: (p) => p.replies, note: null },
  { id: 'activity.unknownReplyStatus', pick: (p) => p.unknownReplyStatus, note: null },
  { id: 'activity.undatedPosts', pick: (p) => p.undated, note: 'Counted in the total, but not shown on the timeline.' },
];

const label = (id: string) => lookupMetric(id)?.label ?? id;

function summaryView(read: ReadModel): ActivityAccountView['summary'] {
  const p = read.posting;
  if (p === null) {
    return {
      help: SUMMARY_HELP,
      available: false,
      reasonText: reasonWords(missingPostingReason(read), null),
      rows: ROWS.map((r) => ({ id: r.id, label: label(r.id), valueText: 'Not available', statusText: 'Not available', note: r.note })),
    };
  }
  const total = p.posts;
  // Sub-counts describe observed posts, so they share the total's status: lower bounds when the
  // read was partial, unknown when the total is unknown.
  const sub = (value: number): Count => ({ value: total.status === 'unknown' ? null : value, status: total.status, reason: total.reason });
  return {
    help: SUMMARY_HELP,
    available: true,
    reasonText: total.status === 'complete' ? null : reasonWords(total.reason, total.value),
    rows: ROWS.map((r) => {
      const words = countWords(sub(r.pick(p)));
      return { id: r.id, label: label(r.id), valueText: words.valueText, statusText: words.statusText, note: r.note };
    }),
  };
}

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

/** Milliseconds at 00:00 UTC for a valid YYYY-MM-DD, else null. */
function dayMs(date: string): number | null {
  if (!ISO_DATE.test(date)) return null;
  const ms = Date.parse(`${date}T00:00:00.000Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(date) ? ms : null;
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${formatCount(n)} ${many}`);

function timelineView(read: ReadModel, maxDays: number): ActivityTimelineView {
  const shell = {
    help: TIMELINE_HELP,
    title: label('activity.dailyTimeline'),
    labelHeader: 'Date (UTC)',
    valueHeader: 'Posts and replies',
  };
  const p = read.posting;
  if (p === null) {
    return {
      ...shell,
      status: 'not-available',
      statusText: 'Not available',
      points: [],
      axisLabels: [],
      emptyText: `Not available: ${reasonWords(missingPostingReason(read), null)}`,
      notes: [],
    };
  }

  const status: Status = p.posts.status === 'unknown' || p.posts.value === null ? 'unknown' : p.posts.status;
  const statusText = status === 'unknown' ? 'Unknown' : status === 'partial' ? 'Partial' : '';

  const counts = new Map<number, number>();
  if (status !== 'unknown') {
    for (const d of p.byUtcDay) {
      const ms = dayMs(d.date);
      if (ms !== null && Number.isFinite(d.posts) && d.posts > 0) counts.set(ms, (counts.get(ms) ?? 0) + d.posts);
    }
  }

  const points: TimelinePoint[] = [];
  const left = { earlierPosts: 0, earlierDays: 0, laterPosts: 0 };
  let capped: { start: number; end: number } | null = null;
  const undated = status === 'unknown' ? 0 : p.undated;
  // G-6: a missing day is a confirmed zero only after a complete read in which every post was dated.
  const gap = status === 'complete' && undated === 0 ? 0 : null;

  if (counts.size > 0) {
    const days = [...counts.keys()];
    const firstPost = Math.min(...days);
    const end = dayMs(read.readAt.slice(0, 10)) ?? Math.max(...days);
    const earliestAllowed = end - (Math.max(1, Math.floor(maxDays)) - 1) * DAY_MS;
    const start = Math.max(firstPost, earliestAllowed);
    if (firstPost < earliestAllowed) capped = { start, end };
    for (const [ms, n] of counts) {
      if (ms > end) left.laterPosts += n;
      else if (ms < start) {
        left.earlierPosts += n;
        left.earlierDays += 1;
      }
    }
    for (let ms = start; ms <= end; ms += DAY_MS) {
      const value = counts.get(ms) ?? gap;
      points.push({ date: isoDay(ms), value, valueText: value === null ? UNKNOWN_TEXT : formatCount(value) });
    }
  }

  const notes: string[] = [];
  if (points.length > 0) notes.push(status === 'partial' ? PARTIAL_GAP_NOTE : gap === null ? UNDATED_GAP_NOTE : GAP_NOTE);
  if (status === 'partial') notes.push(reasonWords(p.posts.reason, p.posts.value));
  if (capped) {
    const range = `${isoDay(capped.start)} to ${isoDay(capped.end)}, UTC`;
    const what = `${plural(left.earlierPosts, 'earlier post', 'earlier posts')} on ${plural(left.earlierDays, 'day', 'days')}`;
    notes.push(`Showing the last ${formatCount(points.length)} days (${range}). ${what} ${left.earlierPosts === 1 ? 'is' : 'are'} not shown.`);
  }
  if (left.laterPosts > 0) {
    notes.push(`${plural(left.laterPosts, 'post is', 'posts are')} dated after the time of reading and ${left.laterPosts === 1 ? 'is' : 'are'} not shown.`);
  }
  if (undated > 0) notes.push(`${undated === 1 ? '1 post has' : `${formatCount(undated)} posts have`} no usable date; they count in the total but not on this chart.`);

  const emptyText =
    points.length > 0
      ? null
      : status === 'unknown'
        ? 'Unknown: no posts were read, so there is no timeline to draw.'
        : status === 'complete' && p.posts.value === 0
          ? 'No posts: every post record was read and there are none.'
          : 'No dated posts were read.';

  return { ...shell, status, statusText, points, axisLabels: axisLabelIndices(points.length), emptyText, notes };
}
