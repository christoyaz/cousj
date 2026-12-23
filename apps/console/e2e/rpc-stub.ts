// What the stand-in staff APIs share: it answers the console's `rpc/*` calls in the browser, so a spec needs no
// local stack and no sign-in (B19). The build's own API URL is only the host the browser is sent to.
import type { Page, Route } from '@playwright/test';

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
