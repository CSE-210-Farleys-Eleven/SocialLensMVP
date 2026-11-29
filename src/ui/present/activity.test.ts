/**
 * Activity presenter (spec US-7, task T14a). Ports every assertion of the old activity-summary and
 * timeline tests (src/ui/present/{activity,timeline}.test.ts before T14a) to the ReadModel. Two
 * behaviours change on purpose, each marked "REPLACED" below:
 *   - a confirmed empty account reads "None" (spec US-11.1), not "0" + "Observed zero";
 *   - a missing analysis reads "Not available" with its reason, as on the Overview (US-5.3).
 * And the G-6 rule is new: after a complete read with undated posts, days without dated posts are
 * unknown, not zero.
 */
import { describe, expect, it } from 'vitest';
import type { PostingFacts, ReadModel } from '../ports/read-model';
import { SAMPLE_READS } from '../samples/read-models';
import { axisLabelIndices, presentActivity, type ActivityAccountView } from './activity';
import { lookupMetric } from './glossary';
import { findJargon, plainTexts } from './jargon';

const sample = (id: string) => SAMPLE_READS.find((s) => s.id === id)!.reads;
const one = (id: string): ActivityAccountView => presentActivity(sample(id)).accounts[0]!;
const base = sample('complete')[0]!;
const READ_AT = '2026-11-10T20:30:00.000Z';

/** A read whose posting facts have exactly these days (a complete read unless overridden). */
function withDays(byUtcDay: { date: string; posts: number }[], over: Partial<PostingFacts> = {}, readAt = READ_AT): ReadModel {
  const dated = byUtcDay.reduce((n, d) => n + d.posts, 0);
  const posts = over.posts ?? { value: dated + (over.undated ?? 0), status: 'complete' as const, reason: null };
  return {
    ...base,
    readAt,
    posting: { originals: posts.value ?? 0, replies: 0, unknownReplyStatus: 0, undated: 0, ...over, posts, byUtcDay },
  };
}
const timeline = (read: ReadModel, maxDays?: number) => presentActivity([read], maxDays).accounts[0]!.timeline;
const keys = (t: ActivityAccountView['timeline']) => t.points.map((p) => p.date);
const values = (t: ActivityAccountView['timeline']) => t.points.map((p) => p.value);
const notes = (t: ActivityAccountView['timeline']) => t.notes.join(' ');

describe('Activity timeline (US-7.1, ported from the old timeline tests)', () => {
  it('US-7.1 fills gaps with zero days from the first post to the read day (UTC)', () => {
    const t = timeline(withDays([{ date: '2026-11-06', posts: 2 }, { date: '2026-11-08', posts: 1 }]));
    expect(keys(t)).toEqual(['2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10']);
    expect(values(t)).toEqual([2, 0, 1, 0, 0]);
  });

  it('US-7.1 crosses month and year boundaries in UTC', () => {
    expect(keys(timeline(withDays([{ date: '2025-12-31', posts: 1 }], {}, '2026-01-02T00:30:00.000Z')))).toEqual([
      '2025-12-31',
      '2026-01-01',
      '2026-01-02',
    ]);
  });

  it('US-7.1 leaves out posts dated after the time of reading, and says so', () => {
    const t = timeline(withDays([{ date: '2026-11-09', posts: 1 }, { date: '9999-12-31', posts: 2 }]));
    expect(keys(t)).toEqual(['2026-11-09', '2026-11-10']);
    expect(notes(t)).toContain('2 posts are dated after the time of reading and are not shown.');
  });

  it('US-7.2 partial read: days with no posts read are unknown, never 0; read days keep their counts', () => {
    const t = timeline(withDays([{ date: '2026-11-06', posts: 2 }, { date: '2026-11-08', posts: 1 }], { posts: { value: 3, status: 'partial', reason: 'record-cap' } }));
    expect(values(t)).toEqual([2, null, 1, null, null]);
    expect(t.points[1]!.valueText).toBe('Unknown');
    expect(notes(t)).toMatch(/shown as unknown, not zero/);
    expect(notes(t)).not.toMatch(/gap is not proof/);
  });

  it('US-7.1 complete read with every post dated: gap days are observed zeros', () => {
    const t = timeline(withDays([{ date: '2026-11-08', posts: 1 }]));
    expect(values(t).every((v) => v !== null)).toBe(true);
    expect(t.points.find((p) => p.value === 0)!.valueText).toBe('0');
  });

  it('US-7.1 (G-6, new) complete read but some posts undated: gap days are unknown, not zero', () => {
    const t = timeline(withDays([{ date: '2026-11-08', posts: 1 }], { undated: 2 }));
    expect(values(t)).toEqual([1, null, null]);
    expect(notes(t)).toContain('Some posts have no usable date, so days without dated posts are shown as unknown, not zero.');
    expect(notes(t)).not.toMatch(/gap is not proof/);
  });

  it('US-7.1 caps the range to the last 365 days and labels what was left out', () => {
    const t = timeline(withDays([{ date: '2019-01-01', posts: 1 }, { date: '2026-11-09', posts: 4 }]));
    expect(t.points).toHaveLength(365);
    expect(t.points[0]!.date).toBe('2025-11-11');
    expect(t.points.at(-1)!.date).toBe('2026-11-10');
    expect(notes(t)).toContain('Showing the last 365 days (2025-11-11 to 2026-11-10, UTC). 1 earlier post on 1 day is not shown.');
  });

  it('US-7.1 the cap is configurable and counts every left-out post and day', () => {
    const t = timeline(withDays([{ date: '2026-11-01', posts: 2 }, { date: '2026-11-02', posts: 3 }, { date: '2026-11-09', posts: 1 }]), 7);
    expect(t.points[0]!.date).toBe('2026-11-04');
    expect(notes(t)).toContain('5 earlier posts on 2 days are not shown.');
  });

  it('US-7.1 a short range is not labelled as capped', () => {
    expect(notes(one('complete').timeline)).not.toMatch(/Showing the last/);
  });

  it('US-12.3 the table values are the bar values, and they sum to the dated posts shown', () => {
    for (const id of ['complete', 'partial']) {
      const read = sample(id)[0]!;
      const t = presentActivity([read]).accounts[0]!.timeline;
      expect(t.points.reduce((n, p) => n + (p.value ?? 0), 0)).toBe(read.posting!.posts.value! - read.posting!.undated);
      for (const p of t.points) expect(p.valueText).toBe(p.value === null ? 'Unknown' : String(p.value));
    }
  });

  it('US-11.3 says UTC in the title and the table header', () => {
    const t = one('complete').timeline;
    expect(t.title).toBe('Posts per day (UTC)');
    expect(t.labelHeader).toBe('Date (UTC)');
  });

  it('US-7.1 notes that a gap is not proof of inactivity when there is data', () => {
    expect(notes(one('complete').timeline)).toMatch(/gap is not proof of inactivity/);
  });

  it('US-7.1 notes undated posts only when there are some', () => {
    expect(notes(one('partial').timeline)).toMatch(/3 posts have no usable date/);
    expect(notes(one('complete').timeline)).not.toMatch(/no usable date/);
  });

  it('US-7.2 partial read: timeline status partial, with the reason in a note', () => {
    const t = one('partial').timeline;
    expect([t.status, t.statusText]).toEqual(['partial', 'Partial']);
    expect(notes(t)).toContain('SocialLens stopped at its 1,000-record limit, so there may be more.');
  });

  it('US-11.1 empty account: no points, and an empty text that says there are no posts', () => {
    const t = one('empty').timeline;
    expect(t.points).toEqual([]);
    expect(t.status).toBe('complete');
    expect(t.emptyText).toBe('No posts: every post record was read and there are none.');
  });

  it('US-11.1 unknown activity: no points and an Unknown empty text, never a zero chart', () => {
    const t = timeline(withDays([], { posts: { value: null, status: 'unknown', reason: 'read-error' } }));
    expect(t.points).toEqual([]);
    expect(t.status).toBe('unknown');
    expect(t.emptyText).toBe('Unknown: no posts were read, so there is no timeline to draw.');
  });

  it('US-5.3 no analysis: an unavailable timeline with its reason, no points, no throw', () => {
    const t = presentActivity(sample('two-accounts')).accounts[1]!.timeline;
    expect(t).toMatchObject({ status: 'not-available', points: [], emptyText: 'Not available: The calculation did not finish. Try "Read again" on the Accounts page.' });
  });

  it('US-7.1 ignores malformed dates instead of drawing them', () => {
    expect(keys(timeline(withDays([{ date: 'not-a-date', posts: 5 }, { date: '2026-11-09', posts: 1 }])))).toEqual(['2026-11-09', '2026-11-10']);
  });

  it('labels the axis: every point up to 12, then first, middle and last', () => {
    expect(axisLabelIndices(0)).toEqual([]);
    expect(axisLabelIndices(1)).toEqual([0]);
    expect(axisLabelIndices(12)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(axisLabelIndices(13)).toEqual([0, 6, 12]);
    expect(axisLabelIndices(30)).toEqual([0, 14, 29]);
    expect(one('complete').timeline.axisLabels).toEqual(axisLabelIndices(one('complete').timeline.points.length));
  });
});

describe('Activity summary (US-7.2, ported from the old activity-summary tests)', () => {
  const ids = ['activity.posts', 'activity.originals', 'activity.replies', 'activity.unknownReplyStatus', 'activity.undatedPosts'];

  it('shows the five counts in a stable order, each labelled from its glossary entry', () => {
    const rows = one('complete').summary.rows;
    expect(rows.map((r) => r.id)).toEqual(ids);
    for (const r of rows) expect(r.label).toBe(lookupMetric(r.id)!.label);
  });

  it('complete read: exact counts with no status label', () => {
    const s = one('complete').summary;
    expect(s.rows.map((r) => [r.valueText, r.statusText])).toEqual([
      ['60', ''],
      ['45', ''],
      ['15', ''],
      ['None', ''],
      ['None', ''],
    ]);
    expect(s.reasonText).toBeNull();
  });

  it('US-7.2 partial read: every count is a lower bound, with the limit named as the reason', () => {
    const s = one('partial').summary;
    expect(s.rows.map((r) => r.valueText)).toEqual(['At least 1,000', 'At least 688', 'At least 300', 'At least 12', 'At least 3']);
    expect(s.rows.every((r) => r.statusText === 'Partial')).toBe(true);
    expect(s.reasonText).toBe('SocialLens stopped at its 1,000-record limit, so there may be more.');
  });

  it('REPLACED (US-11.1): a confirmed empty account reads "None", not "0" + "Observed zero"', () => {
    expect(one('empty').summary.rows.map((r) => r.valueText)).toEqual(['None', 'None', 'None', 'None', 'None']);
  });

  it('US-11.1 unknown activity: every count is "Unknown", never 0, even if a value slipped through', () => {
    const s = presentActivity([withDays([], { posts: { value: 5, status: 'unknown', reason: 'read-error' } })]).accounts[0]!.summary;
    expect(s.rows.every((r) => r.valueText === 'Unknown' && r.statusText === 'Unknown')).toBe(true);
  });

  it.each([
    ['read-error', /could not be read/],
    ['cancelled', /cancelled/],
    ['not-indexed', /index/],
  ] as const)('US-7.2 a partial read caused by %s names that cause', (reason, pattern) => {
    const s = presentActivity([withDays([{ date: '2026-11-09', posts: 3 }], { posts: { value: 3, status: 'partial', reason } })]).accounts[0]!.summary;
    expect(s.reasonText).toMatch(pattern);
  });

  it('a partial read without a reason still explains itself', () => {
    const s = presentActivity([withDays([{ date: '2026-11-09', posts: 1 }], { posts: { value: 1, status: 'partial', reason: null } })]).accounts[0]!.summary;
    expect(s.reasonText).toBe('SocialLens could not read all of this. Try "Read again" on the Accounts page.');
  });

  it('the posts count says it includes replies, and undated posts say they are not on the timeline', () => {
    const rows = one('partial').summary.rows;
    expect(rows[0]!.note).toBe('Includes replies.');
    expect(rows[4]!.note).toBe('Counted in the total, but not shown on the timeline.');
  });

  it('REPLACED (US-5.3): no analysis reads "Not available" everywhere, with the reason, and no throw', () => {
    const s = presentActivity(sample('two-accounts')).accounts[1]!.summary;
    expect(s.available).toBe(false);
    expect(s.rows.every((r) => r.valueText === 'Not available')).toBe(true);
    expect(s.reasonText).toBe('The calculation did not finish. Try "Read again" on the Accounts page.');
  });
});

describe('Activity: page-wide rules', () => {
  const all = () => SAMPLE_READS.map((s) => presentActivity(s.reads));

  it('US-13.3 one section per account in scope', () => {
    expect(presentActivity(sample('two-accounts')).accounts.map((a) => a.heading)).toEqual(['alex.fixture.test', 'alex-work.fixture.test']);
  });

  it('US-14.2 every section says what it shows; US-14.3 no jargon; US-6.6 no score words', () => {
    for (const vm of all()) {
      for (const a of vm.accounts) for (const h of [a.summary.help, a.timeline.help]) expect(h.whatThisShows && h.info).toBeTruthy();
      expect(findJargon(plainTexts(vm))).toEqual([]);
      expect(JSON.stringify(vm)).not.toMatch(/\b(score|grade|rating|risk)/i);
    }
  });

  it('the view model is plain JSON', () => {
    for (const vm of all()) expect(JSON.parse(JSON.stringify(vm))).toEqual(vm);
  });
});
