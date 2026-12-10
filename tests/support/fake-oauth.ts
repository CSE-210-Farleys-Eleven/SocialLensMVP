/**
 * A fake OAuth library for whole-app tests: auth's REAL service (createAuth) over a stand-in for
 * its OAuth port, so sign-in, the return from the sign-in server, restore, sign-out and expiry all
 * run through auth's own code. Sessions talk to the fake network (./fake-network).
 *
 * Browser-safe: no Node-only APIs. Used by tests/integration/ and by the web test entry.
 */
import { createAuth, type AuthDeps, type AuthLocation, type AuthService, type AuthStorage, type OAuthPort, type PortSession } from '../../src/auth';
import { sessionFor, type FakeNetwork } from './fake-network';

/** Which accounts the fake OAuth library holds a session for (the real one keeps this in localStorage). */
export interface SessionList {
  list(): string[];
  add(did: string): void;
  delete(did: string): void;
}

export function memorySessions(initial: readonly string[] = []): SessionList {
  const set = new Set(initial);
  return { list: () => [...set], add: (did) => void set.add(did), delete: (did) => void set.delete(did) };
}

export function memoryStorage(): AuthStorage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

export interface FakeAuthOptions {
  network: FakeNetwork;
  location: AuthLocation;
  /** Auth's own small record. null: accounts are not remembered across reloads. */
  storage: AuthStorage | null;
  sessions: SessionList;
  /** The address of the pretend sign-in server for a typed handle or DID. */
  authorizationUrl(identifier: string): string;
  /** Which account a return from the sign-in server signs in. */
  accountFor(params: URLSearchParams): string;
  now?: () => Date;
  watchExternal?: AuthDeps['watchExternal'];
}

export function createFakeAuth(opts: FakeAuthOptions): AuthService {
  const { network, sessions } = opts;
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
    authorizationUrl: async (identifier) => opts.authorizationUrl(identifier),
    finalize: async (params) => {
      const did = opts.accountFor(params);
      sessions.add(did);
      return portSession(did);
    },
    restore: async (did) => {
      if (!sessions.list().includes(did)) throw new Error('session gone');
      return portSession(did);
    },
    storedDids: () => sessions.list(),
    resolveHandle: async (did) => network.spec.accounts.find((a) => a.did === did)?.handle ?? null,
    isAlive: async (did) => sessions.list().includes(did),
    signOut: async (did) => sessions.delete(did),
    forget: (did) => sessions.delete(did),
    classify: () => ({ code: 'session-expired', retryable: false }),
  };
  return createAuth({
    oauth,
    storage: opts.storage,
    location: opts.location,
    ...(opts.now ? { now: opts.now } : {}),
    ...(opts.watchExternal ? { watchExternal: opts.watchExternal } : {}),
  });
}
