/**
 * The app's configuration: who it is to the sign-in server, where sign-in returns to, and which
 * public servers a read uses. Pure: the environment and the page origin are passed in, so this
 * file has no Vite or browser dependency and is tested from tests/integration/.
 *
 * The production Render origin uses the metadata shipped in public/. Other hosts can set
 * VITE_OAUTH_CLIENT_ID and VITE_OAUTH_REDIRECT_URI for their own published metadata.
 * Local development uses the AT Protocol loopback client.
 */
import { DEFAULT_SCOPE, loopbackClientId } from '../../../src/auth';

export interface AppConfig {
  /** URL of the hosted client-metadata.json, or a loopback client id for local use. */
  clientId: string;
  /** Where the sign-in server sends the user back. */
  redirectUri: string;
  /** The public servers the adapters read from. */
  endpoints: { plcDirectory: string; appView: string };
}

export type Env = Readonly<Record<string, unknown>>;

const renderOrigin = 'https://sociallensmvp-1.onrender.com';

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

/** The page's own root, on 127.0.0.1 when it was opened as localhost (a loopback client must return there). */
function ownRoot(origin: string): string {
  const url = new URL(origin);
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
  return `${url.origin}/`;
}

/**
 * Where to move a page that was opened as `localhost`: the same address on 127.0.0.1, or null
 * when it is fine where it is. Sign-in and saved sessions only work on the 127.0.0.1 address.
 */
export function loopbackAddress(href: string): string | null {
  const url = new URL(href);
  if (url.hostname !== 'localhost') return null;
  url.hostname = '127.0.0.1';
  return url.href;
}

export function resolveConfig(env: Env, origin: string): AppConfig {
  const redirectUri = text(env.VITE_OAUTH_REDIRECT_URI) ?? ownRoot(origin);
  const defaultClientId = origin === renderOrigin
    ? `${renderOrigin}/client-metadata.json`
    : loopbackClientId(redirectUri, DEFAULT_SCOPE);
  return {
    clientId: text(env.VITE_OAUTH_CLIENT_ID) ?? defaultClientId,
    redirectUri,
    endpoints: {
      plcDirectory: text(env.VITE_PLC_DIRECTORY) ?? 'https://plc.directory',
      appView: text(env.VITE_APPVIEW) ?? 'https://public.api.bsky.app',
    },
  };
}
