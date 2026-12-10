/**
 * The analytics Worker. Vite sees `new Worker(new URL(...), { type: 'module' })` and builds
 * src/analytics/worker.ts as its own file, so the calculation runs off the main thread.
 * A fresh Worker per calculation: analytics' client ends it when the result arrives or the read is cancelled.
 */
export const createAnalyticsWorker = (): Worker =>
  new Worker(new URL('../../../src/analytics/worker.ts', import.meta.url), { type: 'module' });
