import { defineConfig, searchForWorkspaceRoot } from 'vite';
import react from '@vitejs/plugin-react';

// Sign-in only works at 127.0.0.1 (not localhost) on a known port: the AT Protocol loopback client
// must return there, and saved sessions belong to that exact address. strictPort makes a busy port
// an error instead of a silent move to another one.
const local = { host: '127.0.0.1', port: 5173, strictPort: true };

// `--mode e2e` builds the browser-test entry (test.html, fake sign-in and network) into its own
// folder. The normal build has index.html only, so nothing from the test entry can ship.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: './',
  // Build output is not source: without this, a test build reloads the page of a running dev server.
  server: { ...local, fs: { allow: [searchForWorkspaceRoot('..')] }, watch: { ignored: ['**/dist/**', '**/dist-e2e/**'] } },
  preview: local,
  build: mode === 'e2e' ? { outDir: 'dist-e2e', rollupOptions: { input: ['index.html', 'test.html'] } } : {},
}));
