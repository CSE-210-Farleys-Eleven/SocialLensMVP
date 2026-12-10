/**
 * The app's configuration: who it is to the sign-in server, where sign-in returns to, and which
 * public servers a read uses. Pure: the environment and the page origin are passed in, so this
 * file has no Vite or browser dependency and is tested from tests/integration/.
 *
 * Known limit: a hosted (non-loopback) origin with no VITE_OAUTH_CLIENT_ID still gets a loopback
 * client id, which a sign-in server will refuse. Hosting is not set up yet; when it is, this
 * should fail loudly instead.
 *
 * Local use needs no setting: AT Protocol OAuth accepts a "loopback" client with no hosted
 * metadata, as long as sign-in returns to 127.0.0.1. A hosted site sets the two VITE_OAUTH values.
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
  return {
    clientId: text(env.VITE_OAUTH_CLIENT_ID) ?? loopbackClientId(redirectUri, DEFAULT_SCOPE),
    redirectUri,
    endpoints: {
      plcDirectory: text(env.VITE_PLC_DIRECTORY) ?? 'https://plc.directory',
      appView: text(env.VITE_APPVIEW) ?? 'https://public.api.bsky.app',
    },
  };
}
