/**
 * The app for browser tests: the same composition as live.ts, with a fake sign-in server and a
 * fake network from tests/support/. Everything else is real: auth's service, the pipeline, every
 * module, the Worker and the pages. Built only by `vite build --mode e2e` (test.html); the
 * production build does not contain this file.
 *
 * Page address: test.html?account=<spec name>&latency=<ms per request>
 *   - Signing in with any handle "navigates" to this same page with sign-in parameters, as a real
 *     sign-in server would, so the return path is exercised.
 *   - Sessions live in sessionStorage, so a reload restores them and a new tab starts signed out.
 */
import { collect } from '../../../src/adapters';
import { analyzeInWorker } from '../../../src/analytics/worker-client';
import { normalize } from '../../../src/normalize';
import { loadAccounts } from '../../../src/registry';
import { ALL_SPECS } from '../../../tests/support/accounts';
import { APPVIEW_ORIGIN, PLC_ORIGIN, createFakeNetwork, type FakeNetwork } from '../../../tests/support/fake-network';
import { createFakeAuth, type SessionList } from '../../../tests/support/fake-oauth';
import { composeApp, type App } from './compose';
import { createAnalyticsWorker } from './worker';

/** Searched for in the production bundle by tests/app/: it must never be there. */
export const TEST_ENTRY_MARKER = 'SOCIALLENS_TEST_ENTRY_DO_NOT_SHIP';

const SESSIONS_KEY = 'sociallens-test:sessions';

function storedSessions(storage: Storage): SessionList {
  const list = (): string[] => JSON.parse(storage.getItem(SESSIONS_KEY) ?? '[]') as string[];
  const save = (dids: string[]) => storage.setItem(SESSIONS_KEY, JSON.stringify(dids));
  return {
    list,
    add: (did) => save([...new Set([...list(), did])]),
    delete: (did) => save(list().filter((d) => d !== did)),
  };
}

export interface TestApp extends App {
  marker: string;
  network: FakeNetwork;
  /** End an account's session as if it expired or was revoked elsewhere. */
  endSession(did: string): void;
}

export function createTestApp(): TestApp {
  const query = new URLSearchParams(window.location.search);
  const spec = ALL_SPECS[query.get('account') ?? 'typical'] ?? ALL_SPECS.typical!;
  const latencyMs = Number(query.get('latency') ?? 0) || 0;
  const network = createFakeNetwork({ ...spec, latencyMs });
  const sessions = storedSessions(window.sessionStorage);
  let external: (() => void) | null = null;

  const clean = (name: string) => name.trim().replace(/^@/, '').toLowerCase();
  const auth = createFakeAuth({
    network,
    sessions,
    storage: window.sessionStorage,
    location: {
      href: () => window.location.href,
      replace: (url) => window.history.replaceState(null, '', url),
      assign: (url) => window.location.assign(url),
    },
    // The pretend sign-in server: straight back to this page, as a different address so the page reloads.
    authorizationUrl: (identifier) => {
      const back = new URL(window.location.href);
      back.searchParams.set('returned', String(Number(back.searchParams.get('returned') ?? 0) + 1));
      back.hash = new URLSearchParams({ state: 'test', code: identifier }).toString();
      return back.href;
    },
    accountFor: (params) => {
      const who = clean(params.get('code') ?? '');
      return (spec.accounts.find((a) => a.did === who || clean(a.handle) === who) ?? spec.accounts[0]!).did;
    },
    watchExternal: (onChange) => ((external = onChange), () => void (external = null)),
  });

  const app = composeApp({
    auth,
    pipeline: {
      loadAccounts,
      // Retries wait between attempts; with no latency asked for, tests do not.
      collect: (request, opts) => collect(request, latencyMs > 0 ? opts : { ...opts, context: { ...opts?.context, sleep: async () => {} } }),
      normalize,
      analyze: (input, signal) => analyzeInWorker(input, createAnalyticsWorker, signal),
      endpoints: { plcDirectory: PLC_ORIGIN, appView: APPVIEW_ORIGIN },
      fetch: network.fetch,
    },
  });
  return {
    ...app,
    marker: TEST_ENTRY_MARKER,
    network,
    endSession: (did) => {
      sessions.delete(did);
      external?.();
    },
  };
}
