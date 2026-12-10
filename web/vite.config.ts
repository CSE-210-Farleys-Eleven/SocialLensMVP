import { defineConfig, searchForWorkspaceRoot } from 'vite';
import react from '@vitejs/plugin-react';

// Sign-in only works at 127.0.0.1 (not localhost) on a known port: the AT Protocol loopback client
// must return there, and saved sessions belong to that exact address. strictPort makes a busy port
// an error instead of a silent move to another one.
const local = { host: '127.0.0.1', port: 5173, strictPort: true };

export default defineConfig({
  plugins: [react()],
  base: './',
  server: { ...local, fs: { allow: [searchForWorkspaceRoot('..')] } },
  preview: local,
});
