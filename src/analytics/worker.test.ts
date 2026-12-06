import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalyticsInput } from './contract';
import { analyze } from './index';

const populated: AnalyticsInput = {
  fetchedAt: '2026-12-05T12:00:00Z',
  posts: [{
    createdAt: '2026-12-04T23:00:00-02:00', isReply: false,
    engagement: { likeCount: 3, replyCount: 1, repostCount: 0, quoteCount: null },
  }],
  coverage: [
    { source: 'fixtures', collection: 'app.bsky.feed.post', fetched: 1, complete: true },
    { source: 'fixtures', collection: 'engagement', fetched: 1, complete: true },
  ],
};
const empty: AnalyticsInput = {
  fetchedAt: populated.fetchedAt, posts: [],
  coverage: populated.coverage.map(entry => ({ ...entry, fetched: 0 })),
};
const partial: AnalyticsInput = {
  ...populated, coverage: populated.coverage.map(entry => ({ ...entry, complete: false })),
};
const undated: AnalyticsInput = {
  ...populated,
  posts: [{ ...populated.posts[0]!, createdAt: '9999-12-31T23:00:00-05:00' }],
};

describe('analytics worker entry point', () => {
  let scope: EventTarget;
  const postMessage = vi.fn();

  beforeEach(async () => {
    vi.resetModules();
    postMessage.mockClear();
    scope = new EventTarget();
    vi.stubGlobal('addEventListener', scope.addEventListener.bind(scope));
    vi.stubGlobal('postMessage', postMessage);
    await import('./worker');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not publish on startup or on an unrelated event', () => {
    expect(postMessage).not.toHaveBeenCalled();
    scope.dispatchEvent(new Event('unrelated'));
    expect(postMessage).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'populated', input: populated },
    { name: 'confirmed empty', input: empty },
    { name: 'partial', input: partial },
    { name: 'undated', input: undated },
  ])('posts the synchronous result for a $name snapshot', ({ input }) => {
    const original = structuredClone(input);
    scope.dispatchEvent(new MessageEvent('message', { data: input }));

    expect(postMessage).toHaveBeenCalledOnce();
    expect(postMessage).toHaveBeenCalledWith(analyze(input));
    expect(input).toEqual(original);
  });

  it('keeps consecutive snapshots independent', () => {
    scope.dispatchEvent(new MessageEvent('message', { data: populated }));
    scope.dispatchEvent(new MessageEvent('message', { data: empty }));

    expect(postMessage).toHaveBeenCalledTimes(2);
    expect(postMessage).toHaveBeenNthCalledWith(1, analyze(populated));
    expect(postMessage).toHaveBeenNthCalledWith(2, analyze(empty));
  });
});
