// What the stand-in staff APIs share: it answers the console's `rpc/*` calls in the browser, so a spec needs no
// local stack and no real IdP. Since B19 the console shows nothing to a visitor with no session, so a spec opens
// its page through `openSignedIn`: the real sign-in flow (the Sign in button, the callback, whoami, the session
// start) against stand-in auth endpoints, never a switch in the console. The build's own API URL is only the host
// the browser is sent to.
import type { Page, Route } from '@playwright/test';
import { en } from './fixtures';

export interface Answer {
  status: number;
  body: unknown;
}

export interface Call {
  name: string;
  args: Record<string, unknown>;
}

export const ok = (body: unknown): Answer => ({ status: 200, body });
/** A refusal in the server's shape (design 03 §1.3). */
export const refuse = (code: string, status: number): Answer => ({
  status,
  body: { code: `PT${String(status)}`, message: code, details: null, hint: `errors.${code}` },
});

/** The boot calls every page makes, for a staff member with `roles`; any other name is answered by the caller. */
export function bootAnswer(
  name: string,
  staff: { user_id: string; display_name: string; roles: string[] },
): Answer | undefined {
  if (name === 'get_public_config') {
    return ok({
      'auth.provider': 'keycloak',
      'app.min_version': { android: '0.0.0', ios: '0.0.0' },
      'app.maintenance': false,
    });
  }
  if (name === 'admin_session_start') return ok({ started_at: new Date().toISOString() });
  if (name !== 'admin_whoami') return undefined;
  return ok({
    ...staff,
    account_status: 'active',
    aal: 'aal2',
    mfa: { required: true, enrolled: true },
    environment: null,
    wallet_provider: null,
    flags: {},
  });
}

/** Routes every `rpc/*` call of the page to `answer`; returns the calls made, in order. */
export async function serveRpc(
  page: Page,
  answer: (name: string, args: Record<string, unknown>) => Answer,
): Promise<Call[]> {
  const calls: Call[] = [];
  await page.route('**/rest/v1/rpc/*', async (route: Route) => {
    const request = route.request();
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'POST, OPTIONS',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    const args = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ name, args });
    const result = answer(name, args);
    await route.fulfill({
      status: result.status,
      headers: cors,
      contentType: 'application/json',
      body: JSON.stringify(result.body),
    });
  });
  return calls;
}

const signedIn = new WeakSet<Page>();
const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** The stand-in session the token endpoint hands back: a well-formed unsigned token, one hour long. */
export function standInSession() {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({
    sub: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b',
    role: 'authenticated',
    aal: 'aal2',
    exp,
  })}.x`;
  return {
    access_token: token,
    refresh_token: 'stand-in-refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user: {
      id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b',
      aud: 'authenticated',
      app_metadata: {},
      user_metadata: {},
    },
  };
}

/** Stand-in auth endpoints: the IdP hop (authorize), the code exchange (token) and the local sign-out (logout). */
async function serveAuth(page: Page): Promise<void> {
  const cors = (request: { headers(): Record<string, string> }) => ({
    'access-control-allow-origin': '*',
    'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
    'access-control-allow-methods': 'POST, OPTIONS',
  });
  // A page that sends the browser back at once: Playwright's WebKit cannot fulfil a 3xx status.
  await page.route('**/auth/v1/authorize**', async (route: Route) => {
    const back = new URL(route.request().url()).searchParams.get('redirect_to') ?? '/';
    const location = new URL(back);
    location.searchParams.set('code', 'stand-in-code');
    const target = location.toString().replaceAll('&', '&amp;').replaceAll('"', '&quot;');
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><meta http-equiv="refresh" content="0;url=${target}">`,
    });
  });
  await page.route('**/auth/v1/token**', async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors(request) });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: cors(request),
      contentType: 'application/json',
      body: JSON.stringify(standInSession()),
    });
  });
  await page.route('**/auth/v1/logout**', async (route: Route) => {
    const request = route.request();
    await route.fulfill({ status: 204, headers: cors(request) });
  });
}

/**
 * Starts the sign-in through the console's own pages (the stand-in auth endpoints, then /login and its button) and
 * returns once the button is pressed: where it ends (the shell, /mfa, /no-access) is the caller's to wait for.
 */
export async function startSignIn(page: Page): Promise<void> {
  await serveAuth(page);
  await page.goto('/login');
  await page.getByRole('button', { name: en('console.login.button') }).click();
}

/**
 * Opens `path` as a signed-in staff member. The first call signs in through the console's own pages (/login, the
 * stand-in IdP, /auth/callback) and then moves to `path` inside the app, since the session lives in memory only and
 * a plain `page.goto` would lose it; later calls on the same page move inside the app too. The staff API must be
 * served first (serveRpc), with a staff member for whoami and the session start.
 */
export async function openSignedIn(page: Page, path = '/'): Promise<void> {
  if (!signedIn.has(page)) {
    await startSignIn(page);
    await page.getByRole('banner').waitFor();
    signedIn.add(page);
  }
  await page.evaluate((to) => {
    window.history.pushState({}, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}
