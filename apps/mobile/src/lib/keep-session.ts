// auth-js signs a member out on any refused token refresh that it does not take for a passing fault, a
// firewall's block page or a rate limit among them. This turns every such answer into "try again later", so
// only a clear refusal from the sign-in server ends the session (B47): the refresh token is revoked, expired
// or reused, the member is banned, or our token hook refuses (08 §5.5). Every other request passes as sent.
const WAIT_MS = 60_000;
const MAX_WAIT_MS = 300_000;

/** GoTrue's error codes for a refresh token or a session that is over (v2.199.0, internal/tokens). */
const OVER = new Set([
  'refresh_token_not_found',
  'refresh_token_already_used',
  'session_expired',
  'session_not_found',
  'user_banned',
  // A stored token GoTrue cannot read: it never becomes valid.
  'validation_failed',
]);
/** Our token hook's refusals: GoTrue sends the hook's message with no error code. */
const HOOK = new Set(['not_eligible', 'account_inactive', 'reauth_required']);

async function refuses(response: Response): Promise<boolean> {
  try {
    const body = JSON.parse(await response.clone().text()) as Record<string, unknown>;
    // The code is `error_code`, or `code` when the request names a newer API version.
    const code = body['error_code'] ?? body['code'];
    const message = body['msg'] ?? body['message'];
    return (
      (typeof code === 'string' && OVER.has(code)) ||
      (typeof message === 'string' && HOOK.has(message))
    );
  } catch {
    return false;
  }
}

/** A 200 that is JSON with no session (a filter's own page) would sign the member out too. */
async function hasNoSession(response: Response): Promise<boolean> {
  try {
    const body = JSON.parse(await response.clone().text()) as Record<string, unknown> | null;
    return typeof body?.['access_token'] !== 'string';
  } catch {
    // Not JSON: auth-js takes that for a passing fault by itself.
    return false;
  }
}

/** 503 is what auth-js keeps the session on, and asks again after. */
const later = () => new Response('{}', { status: 503 });

function isRefresh(input: Parameters<typeof fetch>[0]): boolean {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const { pathname, searchParams } = new URL(url);
  return pathname.endsWith('/auth/v1/token') && searchParams.get('grant_type') === 'refresh_token';
}

export function keepSession(base: typeof fetch): typeof fetch {
  /** No refresh is sent before this time: the server asked us to wait (429). */
  let notBefore = 0;
  return async (input, init) => {
    if (!isRefresh(input)) return base(input, init);
    if (Date.now() < notBefore) return later();
    const response = await base(input, init);
    if (response.ok) return (await hasNoSession(response)) ? later() : response;
    if (response.status === 429) {
      const asked = Number(response.headers.get('retry-after')) * 1000;
      notBefore = Date.now() + Math.min(asked > 0 ? asked : WAIT_MS, MAX_WAIT_MS);
      return later();
    }
    return (await refuses(response)) ? response : later();
  };
}
