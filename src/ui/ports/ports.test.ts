import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { LoadOutcome, LoadStep, SessionSnapshot } from './commands';
import type { ReadModel } from './read-model';

/**
 * Compile-time check that a type is plain JSON: no functions, Date, Map, Set or `undefined`
 * (optional properties are rejected too, because JSON drops them; use `null`).
 * `tsc --noEmit` in `npm run check` fails if any assignment below is not `true`.
 */
type JsonSafe<T> = T extends string | number | boolean | null
  ? true
  : T extends undefined
    ? false
    : T extends (...args: never[]) => unknown
      ? false
      : T extends Date | Map<unknown, unknown> | Set<unknown>
        ? false
        : T extends readonly (infer U)[]
          ? JsonSafe<U>
          : T extends object
            ? { [K in keyof T]-?: JsonSafe<T[K]> }[keyof T] extends true
              ? true
              : false
            : false;

const readModelIsJson: JsonSafe<ReadModel> = true;
const sessionSnapshotIsJson: JsonSafe<SessionSnapshot> = true;
const loadStepIsJson: JsonSafe<LoadStep> = true;
const loadOutcomeIsJson: JsonSafe<LoadOutcome> = true;

const here = dirname(fileURLToPath(import.meta.url));

function example(): ReadModel {
  return {
    did: 'did:plc:fixture-ports',
    origin: 'demo',
    readAt: '2026-11-10T20:30:00.000Z',
    subject: {
      handle: 'ports.fixture.test',
      handleCheck: 'confirmed',
      pdsOrigin: 'https://pds.fixture.test',
      createdAt: '2024-02-01T00:00:00.000Z',
      pastHandles: [{ handle: 'old.fixture.test', firstSeenAt: '2024-02-01T00:00:00.000Z' }],
    },
    collectionTotal: { value: 2, status: 'complete', reason: null },
    collections: [
      {
        nsid: 'app.bsky.feed.like',
        appId: 'app.bsky',
        appName: 'Bluesky',
        analysed: true,
        count: { value: 1000, status: 'partial', reason: 'record-cap' },
      },
      {
        nsid: 'com.example.other.thing',
        appId: 'com.example',
        appName: null,
        analysed: null,
        count: { value: null, status: 'unknown', reason: 'read-error' },
      },
    ],
    posting: {
      posts: { value: 3, status: 'complete', reason: null },
      originals: 2,
      replies: 1,
      unknownReplyStatus: 0,
      undated: 0,
      byUtcDay: [{ date: '2026-11-09', posts: 3 }],
    },
    engagement: {
      postsRead: 3,
      metrics: {
        likes: { total: { value: 5, status: 'complete', reason: null }, measuredPosts: 3 },
        reposts: { total: { value: 0, status: 'complete', reason: null }, measuredPosts: 3 },
        replies: { total: { value: 1, status: 'complete', reason: null }, measuredPosts: 3 },
        quotes: { total: { value: null, status: 'unknown', reason: 'not-indexed' }, measuredPosts: 0 },
      },
    },
    observations: null,
    problems: [
      { severity: 'warning', code: 'record-cap', where: 'app.bsky.feed.like', detail: 'Stopped after 1000 records.', retryable: false },
    ],
    contacted: [
      { role: 'hosting-server', origin: 'https://pds.fixture.test' },
      { role: 'account-directory', origin: 'https://plc.directory' },
    ],
  };
}

describe('ui ports', () => {
  it('are plain JSON types (checked at compile time)', () => {
    expect([readModelIsJson, sessionSnapshotIsJson, loadStepIsJson, loadOutcomeIsJson]).toEqual([true, true, true, true]);
  });

  it('a ReadModel survives a JSON round trip unchanged', () => {
    const model = example();
    expect(JSON.parse(JSON.stringify(model))).toEqual(model);
  });

  it('carry no averages: engagement facts are totals and denominators only', () => {
    const metric = example().engagement!.metrics.likes;
    expect(Object.keys(metric).sort()).toEqual(['measuredPosts', 'total']);
  });

  it('import nothing from outside ports/ (no supplier types)', () => {
    const files = readdirSync(here).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    expect(files.sort()).toEqual(['commands.ts', 'read-model.ts']);
    for (const file of files) {
      const text = readFileSync(join(here, file), 'utf8');
      const specs = [...text.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
      for (const spec of specs) expect(spec, `${file} imports ${spec}`).toMatch(/^\.\/[^/]+$/);
    }
  });
});
