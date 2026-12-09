import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSession, TokenRefreshError } from '@atcute/oauth-browser-client';
import { createAtcutePort } from './atcute';

// Only the session store is replaced; the error classes stay real.
vi.mock('@atcute/oauth-browser-client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@atcute/oauth-browser-client')>();
  return { ...real, configureOAuth: vi.fn(), getSession: vi.fn() };
});

const DID = 'did:plc:fixture-alice';
type Sub = ConstructorParameters<typeof TokenRefreshError>[0];

function port() {
  return createAtcutePort({
    clientId: 'https://app.fixture.test/client-metadata.json',
    redirectUri: 'https://app.fixture.test/',
  });
}

describe('isAlive', () => {
  beforeEach(() => {
    vi.mocked(getSession).mockReset();
  });

  it('asks the server instead of trusting the cached token', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({} as never);
    expect(await port().isAlive(DID)).toBe(true);
    expect(getSession).toHaveBeenCalledWith(DID, { noCache: true });
  });

  it('is false when the refresh shows the session was revoked', async () => {
    vi.mocked(getSession).mockRejectedValueOnce(new TokenRefreshError(DID as Sub, 'session was revoked'));
    expect(await port().isAlive(DID)).toBe(false);
  });

  it('counts an unknown answer (offline) as alive', async () => {
    vi.mocked(getSession).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await port().isAlive(DID)).toBe(true);
  });
});
