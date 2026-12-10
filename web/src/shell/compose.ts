/**
 * The app's composition: the one place that connects auth, the pipeline and the ui.
 *
 * It constructs and passes; it decides nothing. What a read contains is the pipeline's and the
 * modules' business; what a page says is the ui's. No browser global is used here, so the same
 * composition runs in the browser (live.ts), in the test entry, and in tests/integration/.
 */
import type { AuthService } from '../../../src/auth';
import { createPipeline, type PipelineDeps } from '../../../src/pipeline';
import { createLoaderPort, createSessionPort, createWorkspaceActions, createWorkspaceStore } from '../../../src/ui';
import type { WorkspaceActions, WorkspaceStore } from '../../../src/ui';
import { createDemo, demoIds } from './demo';

export interface AppParts {
  /** auth's service: the browser one in production, one over a fake OAuth client in tests. */
  auth: AuthService;
  /** The other modules' entry points and the servers to read from. */
  pipeline: PipelineDeps;
}

export interface App {
  store: WorkspaceStore;
  actions: WorkspaceActions;
  demoIds: string[];
}

export function composeApp(parts: AppParts): App {
  const store = createWorkspaceStore();
  const pipeline = createPipeline(parts.pipeline);
  const actions = createWorkspaceActions({
    store,
    session: createSessionPort(parts.auth),
    loader: createLoaderPort({ pipeline, getSession: (did) => parts.auth.getSession(did) }),
    demo: createDemo(store),
  });
  return { store, actions, demoIds };
}
