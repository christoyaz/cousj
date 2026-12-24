// Sign out with an identity provider's end-session address (design 06 §4.4; BUILD-STEPS B19): the console ends its
// own session, sends the browser to that address with its client id and its /login to come back to, and the
// person confirms there. The IdP is a stand-in page: a local run cannot use Keycloak's, since the console takes
// only an https end-session address. Fictitious data only.
import { en, expect, test } from './fixtures';
import { bootAnswer, openSignedIn, refuse, serveRpc } from './rpc-stub';

const STAFF = { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Lina Fares' };
const LOGOUT = 'https://idp.example.test/logout';

test('sign out goes to the identity provider and comes back to /login', async ({ page }) => {
  await page.route('**/config.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.__COUSJ_CONFIG__ = { idpEndSessionUrls: { keycloak: '${LOGOUT}' } };`,
    }),
  );
  let asked: URL | undefined;
  await page.route(`${LOGOUT}**`, (route) => {
    asked = new URL(route.request().url());
    const back = asked.searchParams.get('post_logout_redirect_uri') ?? '';
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Stand-in</title><a href="${back}">Logout</a>`,
    });
  });
  await serveRpc(page, (name) => {
    const boot = bootAnswer(name, { ...STAFF, roles: ['moderator'] });
    return boot ?? refuse('not_found', 404);
  });
  await openSignedIn(page);
  const ended = page.waitForRequest('**/auth/v1/logout**');
  await page.getByRole('button', { name: en('common.signOut') }).click();
  await ended;
  await page.getByRole('link', { name: 'Logout' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: en('console.login.button') })).toBeVisible();
  expect(asked?.searchParams.get('client_id')).toBe('cousj-supabase');
  expect(asked?.searchParams.get('post_logout_redirect_uri')).toBe(
    `${new URL(page.url()).origin}/login`,
  );
});
