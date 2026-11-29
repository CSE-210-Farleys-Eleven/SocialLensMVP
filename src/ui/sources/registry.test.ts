import { describe, expect, it } from 'vitest';
import { appsFromRegistry, type RegistryInput } from './registry';

const DID = 'did:plc:fixtureregistry00000000001';

/** An AccountsRegistryOutput in the shape of registry PR #21 @ cb667aa (only the fields the UI reads). */
function output(over: Partial<RegistryInput> = {}): RegistryInput {
  return {
    accounts: [
      {
        did: DID,
        apps: [
          { id: 'app.bsky', name: 'Bluesky', supported: true, collections: ['app.bsky.feed.post', 'app.bsky.feed.like'] },
          { id: 'com.whtwnd', name: 'WhiteWind', supported: false, collections: ['com.whtwnd.blog.entry'] },
        ],
      },
    ],
    issues: [],
    complete: true,
    ...over,
  };
}

describe('appsFromRegistry (US-6.4)', () => {
  it('US-6.4 gives the signed-in account’s apps in UI terms: name, whether analysed, collections', () => {
    expect(appsFromRegistry(output(), DID)).toEqual({
      apps: [
        { appId: 'app.bsky', appName: 'Bluesky', analysed: true, collections: ['app.bsky.feed.post', 'app.bsky.feed.like'] },
        { appId: 'com.whtwnd', appName: 'WhiteWind', analysed: false, collections: ['com.whtwnd.blog.entry'] },
      ],
      problems: [],
    });
  });

  it('when the repository could not be listed (no apps, not complete), apps are unknown (null), not "no apps"', () => {
    const r = appsFromRegistry(
      output({
        accounts: [{ did: DID, apps: [] }],
        complete: false,
        issues: [{ source: 'registry', code: 'http-error', severity: 'error', message: 'Could not list the repository.', retryable: true }],
      }),
      DID,
    );
    expect(r.apps).toBeNull();
    expect(r.problems).toEqual([{ severity: 'error', code: 'http-error', where: null, detail: 'Could not list the repository.', retryable: true }]);
  });

  it('a complete listing with no apps is a confirmed empty list', () => {
    expect(appsFromRegistry(output({ accounts: [{ did: DID, apps: [] }] }), DID).apps).toEqual([]);
  });

  it('self-only: apps of any other account are never used', () => {
    expect(appsFromRegistry(output(), 'did:plc:fixturesomeoneelse0000001').apps).toBeNull();
  });

  it('keeps the collection an issue concerns', () => {
    const r = appsFromRegistry(
      output({ issues: [{ source: 'registry', code: 'not-found', severity: 'warning', message: 'Missing.', retryable: false, collection: 'app.bsky.feed.like' }] }),
      DID,
    );
    expect(r.problems[0]!.where).toBe('app.bsky.feed.like');
  });
});
