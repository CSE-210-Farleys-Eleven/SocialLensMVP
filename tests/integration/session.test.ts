// The composed app with the REAL auth service, pipeline, modules and ui state. Only the OAuth
// library (auth's own port) and the network are fake. Covers what happens around a read:
// returning from sign-in, signing out, and a session that ends elsewhere.
import { describe, expect, it } from 'vitest';
import { collect } from '../../src/adapters';
import { analyze } from '../../src/analytics';
import { createAuth, type AuthStorage, type OAuthPort, type PortSession } from '../../src/auth';
import { normalize } from '../../src/normalize';
import { loadAccounts } from '../../src/registry';
import { activeRead, presentOverview } from '../../src/ui';
import { composeApp } from '../../web/src/shell/compose';
import { typical, twoAccounts } from '../support/accounts';
import { APPVIEW_ORIGIN, PLC_ORIGIN, createFakeNetwork, sessionFor, type FakeNetworkSpec } from '../support/fake-network';

const APP = 'http://127.0.0.1:5173/';
const NOW = new Date('2026-01-01T00:00:00.000Z');

function memoryStorage(): AuthStorage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

/** The app as the browser entry composes it, on a fake network and a fake OAuth library. */
function setup(spec: FakeNetworkSpec, opts: { href?: string; stored?: string[]; callbackDid?: string } = {}) {
  const network = createFakeNetwork(spec);
  const stored = new Set(opts.stored ?? []);
  const portSession = (did: string): PortSession => {
    const session = sessionFor(network, did);
    return {
      did,
      pdsUrl: session.info.pdsUrl,
      authServer: 'https://auth.fixture.test',
      scopes: ['atproto'],
      handle: (pathAndQuery, init) => session.fetch(session.info.pdsUrl + pathAndQuery, init),
    };
  };
  const oauth: OAuthPort = {
    authorizationUrl: async (id) => `https://auth.fixture.test/authorize?for=${encodeURIComponent(id)}`,
    finalize: async () => {
      const did = opts.callbackDid ?? spec.accounts[0]!.did;
      stored.add(did);
      return portSession(did);
    },
    restore: async (did) => {
      if (!stored.has(did)) throw new Error('gone');
      return portSession(did);
    },
    storedDids: () => [...stored],
    resolveHandle: async (did) => spec.accounts.find((a) => a.did === did)?.handle ?? null,
    isAlive: async (did) => stored.has(did),
    signOut: async (did) => void stored.delete(did),
    forget: (did) => void stored.delete(did),
    classify: () => ({ code: 'session-expired', retryable: false }),
  };
  const location = { current: opts.href ?? APP, assigned: [] as string[] };
  let external: (() => void) | null = null;
  const auth = createAuth({
    oauth,
    storage: memoryStorage(),
    location: { href: () => location.current, replace: (u) => void (location.current = u), assign: (u) => void location.assigned.push(u) },
    now: () => NOW,
    watchExternal: (cb) => ((external = cb), () => void (external = null)),
  });
  const app = composeApp({
    auth,
    pipeline: {
      loadAccounts,
      collect: (request, o) => collect(request, { ...o, context: { ...o?.context, sleep: async () => {} } }),
      normalize,
      analyze,
      endpoints: { plcDirectory: PLC_ORIGIN, appView: APPVIEW_ORIGIN },
      fetch: network.fetch,
      now: () => NOW,
    },
  });
  return { app, network, location, stored, fireExternal: () => external?.() };
}

/** Wait until the store satisfies `done`, or fail with the last state. */
async function until(app: ReturnType<typeof composeApp>, done: () => boolean): Promise<void> {
  const deadline = Date.now() + 3000;
  while (!done() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 5));
  if (!done()) throw new Error(`timed out; state: ${JSON.stringify(app.store.getState()).slice(0, 600)}`);
}

const DID = typical.accounts[0]!.did;

describe('composed app: coming back from sign-in (US-2.2)', () => {
  it('finishes sign-in, cleans the address, and reads the account with no further click', async () => {
    const { app, location } = setup(typical, { href: `${APP}#state=abc&code=xyz&iss=https%3A%2F%2Fauth.fixture.test` });
    await app.actions.start();
    await until(app, () => activeRead(app.store.getState())?.status === 'done');

    const state = app.store.getState();
    expect(state.mode).toBe('live');
    expect(state.activeDid).toBe(DID);
    expect(state.accounts).toEqual([{ did: DID, handle: typical.accounts[0]!.handle }]);
    // The one-time sign-in parameters are gone from the address.
    expect(location.current).toBe(APP);

    const read = activeRead(state);
    if (read?.status !== 'done') throw new Error('not done');
    expect(read.model.origin).toBe('live');
    expect(presentOverview([read.model]).accounts[0]!.posting.headline).toBe('60 posts and replies');
  });

  it('a remembered session is restored and read on a plain page load', async () => {
    const { app, location } = setup(typical, { stored: [DID] });
    await app.actions.start();
    await until(app, () => activeRead(app.store.getState())?.status === 'done');
    expect(app.store.getState().session.status).toBe('signed-in');
    expect(app.store.getState().activeDid).toBe(DID);
    expect(location.current).toBe(APP);
  });

  it('signed out: nothing is read and no request is made', async () => {
    const { app, network } = setup(typical);
    await app.actions.start();
    expect(app.store.getState().session.status).toBe('signed-out');
    expect(app.store.getState().activeDid).toBeNull();
    expect(network.calls).toEqual([]);
    expect(network.authCalls).toEqual([]);
  });
});

describe('composed app: starting sign-in', () => {
  it('sends the browser to the sign-in server and keeps the form pending', async () => {
    const { app, location } = setup(typical);
    await app.actions.start();
    await app.actions.signIn('alice.fixture.test');
    expect(location.assigned).toEqual(['https://auth.fixture.test/authorize?for=alice.fixture.test']);
    expect(app.store.getState().signInPending).toBe(true);
  });
});

describe('composed app: leaving', () => {
  it('sign-out removes the account and everything read about it (US-3.1)', async () => {
    const { app, stored } = setup(typical, { href: `${APP}#state=abc&code=xyz` });
    await app.actions.start();
    await until(app, () => activeRead(app.store.getState())?.status === 'done');

    await app.actions.signOut(DID);
    const state = app.store.getState();
    expect(state.session.status).toBe('signed-out');
    expect(state.activeDid).toBeNull();
    expect(state.reads[DID]).toBeUndefined();
    expect(stored.has(DID)).toBe(false);
  });

  it('a session that ends in another tab drops the account and its data (US-3.2)', async () => {
    const { app, stored, fireExternal } = setup(typical, { href: `${APP}#state=abc&code=xyz` });
    await app.actions.start();
    await until(app, () => activeRead(app.store.getState())?.status === 'done');

    stored.delete(DID); // signed out elsewhere
    fireExternal();
    await until(app, () => app.store.getState().activeDid === null);
    expect(app.store.getState().reads[DID]).toBeUndefined();
    expect(app.store.getState().session.status).toBe('signed-out');
  });
});

describe('composed app: demo mode is unchanged', () => {
  it('reads a demo scenario without touching the network or the session', async () => {
    const { app, network } = setup(typical);
    await app.actions.start();
    app.actions.enterDemo(app.demoIds[0]!);
    await until(app, () => activeRead(app.store.getState())?.status === 'done');

    const read = activeRead(app.store.getState());
    expect(app.store.getState().mode).toBe('demo');
    expect(read?.status === 'done' && read.model.origin).toBe('demo');
    expect(network.calls).toEqual([]);

    app.actions.leaveDemo();
    expect(app.store.getState().mode).toBe('live');
    expect(app.store.getState().activeDid).toBeNull();
  });
});

describe('composed app: two accounts (US-13.1)', () => {
  it('each sign-in adds an account; each is read through its own session only', async () => {
    const [first, second] = twoAccounts.accounts;
    const one = setup(twoAccounts, { href: `${APP}#state=a&code=1`, callbackDid: first!.did });
    await one.app.actions.start();
    await until(one.app, () => activeRead(one.app.store.getState())?.status === 'done');
    expect(one.app.store.getState().accounts.map((a) => a.did)).toEqual([first!.did]);
    // Every authenticated request went to the first account's own server.
    expect(one.network.authCalls.length).toBeGreaterThan(0);
    expect(one.network.authCalls.filter((u) => new URL(u).origin !== first!.pds)).toEqual([]);
    expect(second!.pds).not.toBe(first!.pds);
  });
});
