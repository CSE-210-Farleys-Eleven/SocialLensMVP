import { describe, expect, it } from 'vitest';
import type { Count, ReadModel } from '../ports/read-model';
import { SAMPLE_READS } from './read-models';

const all = (): ReadModel[] => SAMPLE_READS.flatMap((s) => s.reads);
const byId = (id: string) => SAMPLE_READS.find((s) => s.id === id)!;

/** The honesty invariants every Count must satisfy (spec §2, US-11.1). */
function expectHonestCount(c: Count, where: string): void {
  switch (c.status) {
    case 'complete':
      expect(c.value, `${where}: complete has a value`).not.toBeNull();
      expect(c.reason, `${where}: complete has no reason`).toBeNull();
      break;
    case 'partial':
      expect(c.value, `${where}: partial is a lower bound, so it has a value`).not.toBeNull();
      expect(c.reason, `${where}: partial says why`).not.toBeNull();
      break;
    case 'unknown':
    case 'not-available':
      expect(c.value, `${where}: ${c.status} is never a number`).toBeNull();
      expect(c.reason, `${where}: ${c.status} says why`).not.toBeNull();
      break;
  }
}

describe('sample reads (demo ReadModels)', () => {
  it('cover all five demo scenarios', () => {
    expect(SAMPLE_READS.map((s) => [s.id, s.reads.length])).toEqual([
      ['complete', 1],
      ['partial', 1],
      ['empty', 1],
      ['two-accounts', 2],
      ['investigation', 1],
    ]);
  });

  it('are plain JSON', () => {
    for (const read of all()) expect(JSON.parse(JSON.stringify(read))).toEqual(read);
  });

  it('use only fixture identities and are marked demo', () => {
    for (const read of all()) {
      expect(read.did).toMatch(/^did:plc:fixture/);
      expect(read.origin).toBe('demo');
      const handles = [read.subject.handle, ...(read.subject.pastHandles ?? []).map((h) => h.handle)];
      for (const h of handles) expect(h ?? 'x.fixture.test').toMatch(/\.fixture\.test$/);
      expect(read.contacted).toEqual([]); // demo data contacts no server (as the translator reports for fixtures)
    }
  });

  it('every count is honest: unknown is never a number, partial and unknown say why', () => {
    for (const read of all()) {
      for (const c of read.collections) expectHonestCount(c.count, `${read.did} ${c.nsid}`);
      if (read.posting) expectHonestCount(read.posting.posts, `${read.did} posts`);
      for (const [id, m] of Object.entries(read.engagement?.metrics ?? {})) expectHonestCount(m.total, `${read.did} ${id}`);
    }
  });

  it('collections are unique per read and belong to their app', () => {
    for (const read of all()) {
      const nsids = read.collections.map((c) => c.nsid);
      expect(new Set(nsids).size).toBe(nsids.length);
      for (const c of read.collections) expect(c.nsid.startsWith(`${c.appId}.`)).toBe(true);
      expectHonestCount(read.collectionTotal, `${read.did} collectionTotal`);
      if (read.collectionTotal.status === 'complete') expect(read.collectionTotal.value).toBe(read.collections.length);
    }
  });

  it('posting facts are internally consistent', () => {
    for (const read of all()) {
      const p = read.posting;
      if (!p) continue;
      const dates = p.byUtcDay.map((d) => d.date);
      expect(dates).toEqual([...new Set(dates)].sort());
      for (const d of p.byUtcDay) expect(d.posts).toBeGreaterThan(0);
      const dated = p.byUtcDay.reduce((n, d) => n + d.posts, 0);
      expect(dated + p.undated, `${read.did}: dated + undated = observed posts`).toBe(p.posts.value);
      expect(p.originals + p.replies + p.unknownReplyStatus).toBe(p.posts.value);
    }
  });

  it('engagement denominators never exceed the posts read', () => {
    for (const read of all()) {
      const e = read.engagement;
      if (!e) continue;
      for (const m of Object.values(e.metrics)) {
        expect(m.measuredPosts).toBeGreaterThanOrEqual(0);
        if (e.postsRead !== null) expect(m.measuredPosts).toBeLessThanOrEqual(e.postsRead);
      }
    }
  });

  it('partial exercises the hard cases: a capped read, a failed read, hostile text and a non-https origin', () => {
    const [read] = byId('partial').reads;
    const reasons = read!.collections.map((c) => c.count.reason);
    expect(reasons).toContain('record-cap');
    expect(reasons).toContain('read-error');
    expect(read!.problems.some((p) => /<[a-z]/i.test(p.detail))).toBe(true);
    expect(read!.subject.pdsOrigin).toMatch(/^javascript:/);
    expect(read!.posting!.undated).toBeGreaterThan(0);
    expect(read!.engagement!.metrics.quotes.total.status).toBe('unknown');
  });

  it('empty is confirmed zeros, not unknowns', () => {
    const [read] = byId('empty').reads;
    expect(read!.collections.every((c) => c.count.status === 'complete' && c.count.value === 0)).toBe(true);
    expect(read!.posting!.posts).toEqual({ value: 0, status: 'complete', reason: null });
    expect(read!.engagement!.postsRead).toBe(0);
  });

  it('has a recent activity spike and distinct gaps worth investigating', () => {
    const [read] = byId('investigation').reads;
    expect(read!.posting!.byUtcDay.at(-1)?.date).toBe('2026-12-09');
    expect(read!.posting!.byUtcDay.find(day => day.date === '2026-11-27')?.posts).toBe(48);
    expect(read!.subject.pastHandles).toHaveLength(3);
    expect(read!.collections.filter(collection => collection.count.reason === 'not-read')).toHaveLength(2);
    expect(read!.engagement!.metrics.likes.measuredPosts).toBeGreaterThan(read!.engagement!.metrics.quotes.measuredPosts);
  });

  it('two accounts are different accounts read at different times', () => {
    const [a, b] = byId('two-accounts').reads;
    expect(a!.did).not.toBe(b!.did);
    expect(a!.readAt).not.toBe(b!.readAt);
  });
});
