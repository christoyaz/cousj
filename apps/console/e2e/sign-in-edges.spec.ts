// The three edges of the sign-in in a real browser (design 06 §4.2 to §4.6; B19): a member with no staff role or a
// restricted account is shown the No access page and can leave; a wrong code on /mfa is refused, keeps the page and
// takes the next code; a session ends on its limits (the server's 8-hour sign-in, the 15-minute idle limit) and the
// sign-in page says why. The server and the identity provider are stand-ins; the pages and the sign-in flow are the
// console's own. The second factor is an existing one (the code box only): no authenticator key is ever on the
// page, so a failed expect can never save one into a page snapshot. Fictitious data only.
import { en, expect, test } from './fixtures';
import {
  bootAnswer,
  ok,
  openSignedIn,
  refuse,
  serveRpc,
  standInSession,
  startSignIn,
} from './rpc-stub';

const STAFF = { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Joseph Chahine' };

test.describe('no access', () => {
  for (const [cause, roles, status, sentence] of [
    ['not staff', [], 'active', 'console.noAccess.not_staff'],
    ['a restricted account', ['moderator'], 'suspended', 'console.noAccess.restricted'],
  ] as const) {
    test(`${cause}: the page says so, and Sign out goes back to the sign-in page`, async ({
      page,
    }) => {
      const calls = await serveRpc(page, (name) => {
        if (name === 'admin_whoami') {
          return ok({
            ...STAFF,
            roles,
            account_status: status,
            aal: 'aal2',
            mfa: { required: true, enrolled: true },
            environment: null,
            wallet_provider: null,
            flags: {},
          });
        }
        return bootAnswer(name, { ...STAFF, roles: [...roles] }) ?? refuse('not_found', 404);
      });
      await startSignIn(page);
      await expect(page.getByRole('heading', { name: en('console.noAccess.title') })).toBeVisible();
      await expect(page.getByText(en(sentence))).toBeVisible();
      // No staff session was ever started for this account, and no console page is behind the page.
      expect(calls.map((call) => call.name)).not.toContain('admin_session_start');
      await expect(page.getByRole('banner')).toHaveCount(0);

      await page.getByRole('button', { name: en('common.signOut') }).click();
      await expect(page).toHaveURL(/\/login\?reason=denied$/u);
      await expect(page.getByRole('status')).toHaveText(en('console.login.reason.denied'));
    });
  }
});

test.describe('the second factor', () => {
  test('a wrong code is refused on /mfa and the next code starts the session', async ({ page }) => {
    const FACTOR = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
    const RIGHT = '123456';
    let verified = false;
    const calls = await serveRpc(page, (name) => {
      if (name === 'admin_whoami') {
        return ok({
          ...STAFF,
          roles: ['moderator'],
          account_status: 'active',
          aal: verified ? 'aal2' : 'aal1',
          mfa: { required: true, enrolled: true },
          environment: null,
          wallet_provider: null,
          flags: {},
        });
      }
      if (name === 'admin_session_start' && !verified) return refuse('mfa_required', 403);
      return bootAnswer(name, { ...STAFF, roles: ['moderator'] }) ?? refuse('not_found', 404);
    });
    // The auth endpoints the code box uses: the member's factors (one verified authenticator), a challenge and the
    // check of the code. The right code is the only one the stand-in accepts.
    // The answer to the browser's pre-flight echoes the headers it asks for (a bare `*` does not cover
    // Authorization), as the shared stand-in does.
    const corsOf = (route: import('@playwright/test').Route) => ({
      'access-control-allow-origin': '*',
      'access-control-allow-headers':
        route.request().headers()['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    });
    const answer = async (
      route: import('@playwright/test').Route,
      status: number,
      body: unknown,
    ) => {
      await route.fulfill({
        status,
        headers: corsOf(route),
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
    };
    await page.route('**/auth/v1/user', async (route) => {
      if (route.request().method() === 'OPTIONS')
        return route.fulfill({ status: 204, headers: corsOf(route) });
      return answer(route, 200, {
        id: STAFF.user_id,
        aud: 'authenticated',
        app_metadata: {},
        user_metadata: {},
        factors: [
          {
            id: FACTOR,
            friendly_name: 'CoUSJ console',
            factor_type: 'totp',
            status: 'verified',
            created_at: '2026-12-20T08:00:00Z',
            updated_at: '2026-12-20T08:00:00Z',
          },
        ],
      });
    });
    await page.route(`**/auth/v1/factors/${FACTOR}/challenge`, async (route) => {
      if (route.request().method() === 'OPTIONS')
        return route.fulfill({ status: 204, headers: corsOf(route) });
      return answer(route, 200, {
        id: 'stand-in-challenge',
        type: 'totp',
        expires_at: Math.floor(Date.now() / 1000) + 300,
      });
    });
    const codes: string[] = [];
    await page.route(`**/auth/v1/factors/${FACTOR}/verify`, async (route) => {
      if (route.request().method() === 'OPTIONS')
        return route.fulfill({ status: 204, headers: corsOf(route) });
      const code = (route.request().postDataJSON() as { code: string }).code;
      codes.push(code);
      if (code !== RIGHT) {
        return answer(route, 400, {
          code: 400,
          error_code: 'mfa_verification_failed',
          msg: 'Invalid TOTP code entered',
        });
      }
      verified = true;
      return answer(route, 200, standInSession());
    });

    await startSignIn(page);
    await expect(page).toHaveURL(/\/mfa$/u);
    const box = page.getByRole('textbox', { name: en('console.mfa.code') });
    const verify = page.getByRole('button', { name: en('console.mfa.verify') });
    await expect(
      page.getByRole('heading', { name: en('console.mfa.title.challenge') }),
    ).toBeVisible();
    await expect(verify).toBeDisabled();

    await box.fill('000000');
    await verify.click();
    await expect(page.getByRole('alert')).toHaveText(en('console.mfa.rejected'));
    // The page stays, the box is empty and has the focus for the next code, and no session started.
    await expect(page).toHaveURL(/\/mfa$/u);
    await expect(box).toHaveValue('');
    await expect(box).toBeFocused();
    expect(calls.map((call) => call.name)).not.toContain('admin_session_start');

    await box.fill(RIGHT);
    await verify.click();
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page).toHaveURL(/\/$/u);
    expect(codes).toEqual(['000000', RIGHT]);
    expect(calls.map((call) => call.name)).toContain('admin_session_start');
  });
});

test.describe('a session that ends', () => {
  test('the server’s 8-hour sign-in limit sends the next page read to the sign-in page', async ({
    page,
  }) => {
    let tooOld = false;
    await serveRpc(page, (name) => {
      const boot = bootAnswer(name, { ...STAFF, roles: ['admin'] });
      if (boot !== undefined) return boot;
      if (tooOld) return refuse('reauth_required', 403);
      return ok([]);
    });
    await openSignedIn(page, '/');
    await expect(page.getByRole('banner')).toBeVisible();
    tooOld = true;
    // A page that reads: the Audit trail's list is refused with reauth_required.
    await openSignedIn(page, '/audit');
    await expect(page).toHaveURL(/\/login\?reason=expired$/u);
    await expect(page.getByRole('status')).toHaveText(en('console.login.reason.expired'));
    await expect(page.getByRole('banner')).toHaveCount(0);
  });

  test('15 minutes without activity warn at 13 and sign out at 15', async ({ page }) => {
    await page.clock.install();
    await serveRpc(page, (name) => {
      return bootAnswer(name, { ...STAFF, roles: ['moderator'] }) ?? ok([]);
    });
    await openSignedIn(page, '/');
    await expect(page.getByRole('banner')).toBeVisible();

    // Quiet for 12:50: no warning yet. Past 13:00 the warning shows and the page is still signed in at 14:40.
    await page.clock.fastForward('12:50');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.clock.fastForward('00:20');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.clock.fastForward('01:30');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page).not.toHaveURL(/\/login/u);
    await page.clock.fastForward('01:00');
    await expect(page).toHaveURL(/\/login\?reason=idle$/u);
    await expect(page.getByRole('status')).toHaveText(en('console.login.reason.idle'));
    await expect(page.getByRole('banner')).toHaveCount(0);
  });
});
