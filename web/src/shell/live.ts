/**
 * The live app: the composition (compose.ts) given the real browser pieces. This is the only file
 * that names every module, and it only hands them over.
 */
import { collect } from '../../../src/adapters';
import { analyzeInWorker } from '../../../src/analytics/worker-client';
import { createBrowserAuth } from '../../../src/auth';
import { normalize } from '../../../src/normalize';
import { loadAccounts } from '../../../src/registry';
import { composeApp, type App } from './compose';
import { resolveConfig } from './config';
import { createAnalyticsWorker } from './worker';

export function createLiveApp(): App {
  const config = resolveConfig(import.meta.env, window.location.origin);
  return composeApp({
    auth: createBrowserAuth({ clientId: config.clientId, redirectUri: config.redirectUri }),
    pipeline: {
      loadAccounts,
      collect,
      normalize,
      analyze: (input, signal) => analyzeInWorker(input, createAnalyticsWorker, signal),
      endpoints: config.endpoints,
    },
  });
}
