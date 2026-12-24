// The hosts the staging checks may be aimed at (design 08 §25: security testing runs against our own local
// stack and our staging host, never anyone else's). Every check in this folder asks here before it sends a byte.

const STAGING_API = 'api.cousj-staging.duckdns.org';
const LOOPBACK = new Set(['127.0.0.1', 'localhost']);

export interface Target {
  /** The API origin, with no path. */
  api: string;
  local: boolean;
}

export function targetOf(value: string): Target {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (url !== undefined && url.username === '' && url.password === '' && url.pathname === '/') {
    if (url.protocol === 'http:' && LOOPBACK.has(url.hostname)) {
      return { api: url.origin, local: true };
    }
    if (url.protocol === 'https:' && url.host === STAGING_API) {
      return { api: url.origin, local: false };
    }
  }
  throw new Error('refusing: the API must be the local stack or our staging host');
}

/** The app redirect GoTrue allows on that stack (design 01 §7.3). */
export function redirectFor(target: Target): string {
  return `${target.local ? 'cousj-dev' : 'cousj-staging'}://auth/callback`;
}
