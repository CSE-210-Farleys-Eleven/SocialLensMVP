// The app's sign-in configuration: loopback defaults for local use, overridable for a hosted site.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { loopbackAddress, resolveConfig } from '../../web/src/shell/config';

describe('resolveConfig', () => {
  it('uses the published Render OAuth metadata and callback without build variables', () => {
    const origin = 'https://sociallensmvp-1.onrender.com';
    const config = resolveConfig({}, origin);
    const metadata = JSON.parse(readFileSync(new URL('../../web/public/client-metadata.json', import.meta.url), 'utf8'));
    expect(config.clientId).toBe(`${origin}/client-metadata.json`);
    expect(config.redirectUri).toBe(`${origin}/`);
    expect(metadata).toMatchObject({
      client_id: config.clientId,
      redirect_uris: [config.redirectUri],
      scope: 'atproto',
    });
  });

  it('defaults to a loopback client that returns to the page it was opened on', () => {
    const config = resolveConfig({}, 'http://127.0.0.1:5173');
    expect(config.redirectUri).toBe('http://127.0.0.1:5173/');
    // AT Protocol loopback client id: http://localhost with the return address and scope as parameters.
    const id = new URL(config.clientId);
    expect(id.origin).toBe('http://localhost');
    expect(id.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:5173/');
    expect(id.searchParams.get('scope')).toBe('atproto');
  });

  it('returns to 127.0.0.1 even when the page was opened as localhost (the protocol requires it)', () => {
    expect(resolveConfig({}, 'http://localhost:5173').redirectUri).toBe('http://127.0.0.1:5173/');
  });

  it('uses the configured identity and return address for a hosted site', () => {
    const config = resolveConfig(
      { VITE_OAUTH_CLIENT_ID: 'https://sociallens.fixture.test/client-metadata.json', VITE_OAUTH_REDIRECT_URI: 'https://sociallens.fixture.test/' },
      'https://sociallens.fixture.test',
    );
    expect(config.clientId).toBe('https://sociallens.fixture.test/client-metadata.json');
    expect(config.redirectUri).toBe('https://sociallens.fixture.test/');
  });

  it('ignores blank values, and a client id given without its return address still returns to this page', () => {
    const config = resolveConfig({ VITE_OAUTH_CLIENT_ID: '  ', VITE_OAUTH_REDIRECT_URI: '' }, 'http://127.0.0.1:5173');
    expect(new URL(config.clientId).origin).toBe('http://localhost');
    expect(resolveConfig({ VITE_OAUTH_CLIENT_ID: 'https://sociallens.fixture.test/client-metadata.json' }, 'https://sociallens.fixture.test').redirectUri)
      .toBe('https://sociallens.fixture.test/');
  });

  it('names the public servers the read uses, overridable for tests', () => {
    expect(resolveConfig({}, 'http://127.0.0.1:5173').endpoints).toEqual({ plcDirectory: 'https://plc.directory', appView: 'https://public.api.bsky.app' });
    expect(resolveConfig({ VITE_PLC_DIRECTORY: 'https://plc.fixture.test', VITE_APPVIEW: 'https://appview.fixture.test' }, 'http://127.0.0.1:5173').endpoints)
      .toEqual({ plcDirectory: 'https://plc.fixture.test', appView: 'https://appview.fixture.test' });
  });
});

describe('loopbackAddress', () => {
  it('moves a page opened as localhost to the same place on 127.0.0.1', () => {
    expect(loopbackAddress('http://localhost:5173/?x=1#team')).toBe('http://127.0.0.1:5173/?x=1#team');
  });

  it('leaves 127.0.0.1 and hosted addresses alone', () => {
    expect(loopbackAddress('http://127.0.0.1:5173/')).toBeNull();
    expect(loopbackAddress('https://sociallens.fixture.test/')).toBeNull();
    expect(loopbackAddress('https://localhost.fixture.test/')).toBeNull();
  });
});
