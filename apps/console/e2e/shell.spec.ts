// The console shell in a real browser behind Caddy (design 06 §8.1, §7.2, §13.3; B18b): it starts only after
// get_public_config() answers, shows the shell, keeps nothing in browser storage, and every page passes axe
// with no CSP violation (the fixture). A visitor with no session sees only the sign-in page (B19); the specs open
// the shell as a signed-in moderator through the stand-in IdP (rpc-stub.ts).
import type { Page } from '@playwright/test';
import { en, expect, expectAccessible, test } from './fixtures';
import { bootAnswer, openSignedIn, refuse, serveRpc } from './rpc-stub';

const MODERATOR = {
  user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b',
  display_name: 'Lina Fares',
  roles: ['moderator'],
};

/** A staff API that answers the boot calls and nothing else (the pages' own reads are refused as not found). */
function serveBoot(page: Page) {
  return serveRpc(page, (name) => bootAnswer(name, MODERATOR) ?? refuse('not_found', 404));
}

test('the shell starts after get_public_config() and is accessible', async ({ page }) => {
  await serveBoot(page);
  const config = page.waitForResponse((response) =>
    response.url().includes('/rpc/get_public_config'),
  );
  await openSignedIn(page, '/');
  expect((await config).status()).toBe(200);
  await expect(page.getByRole('banner')).toContainText(en('console.shell.productName'));
  await expect(page.getByRole('banner')).toContainText(en('console.shell.env.local'));
  await expect(page).toHaveTitle(en('console.shell.productName'));
  await expectAccessible(page);
});

test('a visitor with no session is sent to the sign-in page, whatever address was asked for', async ({
  page,
}) => {
  await serveBoot(page);
  // The server's single-page fallback serves the deep link; the console then finds no session.
  await page.goto('/no/such/page');
  await expect(page.getByRole('heading', { name: en('console.login.title') })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('banner')).toHaveCount(0);
  await expectAccessible(page);
});

test('a signed-in deep link shows Page not found', async ({ page }) => {
  await serveBoot(page);
  await openSignedIn(page, '/no/such/page');
  await expect(page.getByRole('heading', { name: en('console.notFound.title') })).toBeVisible();
  await expectAccessible(page);
});

test('under 1024 px the Menu button opens the sections; above it they show', async ({ page }) => {
  await serveBoot(page);
  await openSignedIn(page, '/');
  const nav = page.getByRole('navigation', {
    name: en('console.shell.navigation'),
    includeHidden: true,
  });
  const menu = page.getByRole('button', { name: en('console.shell.menu') });
  const width = page.viewportSize()?.width ?? 0;
  if (width >= 1024) {
    await expect(menu).toBeHidden();
    await expect(nav).toHaveCSS('display', 'block');
    return;
  }
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(nav).toHaveCSS('display', 'none');
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  // The sections arrive with their pages (B19 and later), so the open nav is still empty: shown, zero height.
  await expect(nav).toHaveCSS('display', 'block');
  await expectAccessible(page);
});

test('with the service down the console says so and offers Retry (06 §7.2)', async ({ page }) => {
  await page.route('**/rest/v1/rpc/get_public_config', (route) => route.abort('connectionrefused'));
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: en('console.boot.unavailable.title') }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: en('console.boot.retry') })).toBeVisible();
  await expectAccessible(page);
  // The service is back: Retry starts the console without a reload.
  await page.unroute('**/rest/v1/rpc/get_public_config');
  await page.getByRole('button', { name: en('console.boot.retry') }).click();
  await expect(page.getByRole('heading', { name: en('console.login.title') })).toBeVisible();
});

test('Sign out in the top bar returns to the sign-in page with its reason', async ({ page }) => {
  await serveBoot(page);
  await openSignedIn(page, '/');
  await expect(page.getByRole('banner')).toContainText(MODERATOR.display_name);
  await page.getByRole('button', { name: en('common.signOut') }).click();
  await expect(page).toHaveURL(/\/login\?reason=signed_out$/);
  await expect(page.getByText(en('console.login.reason.signed_out'))).toBeVisible();
  await expectAccessible(page);
  // The session is gone: the shell does not come back by going back or by asking for it.
  await page.goBack();
  await expect(page.getByRole('banner')).toHaveCount(0);
});

test('nothing is kept in browser storage and no cookie is set (06 R-5, §2)', async ({
  page,
  context,
}) => {
  await serveBoot(page);
  await openSignedIn(page, '/');
  await expect(page.getByRole('banner')).toBeVisible();
  // Playwright's own view of the origin: its cookies and its localStorage.
  const state = await context.storageState();
  expect(state.cookies).toEqual([]);
  expect(state.origins.flatMap((origin) => origin.localStorage)).toEqual([]);
  // sessionStorage is not in it, so the spec reads the keys itself, only to prove there are none.
  const session = await page.evaluate(() => Object.keys(window.sessionStorage));
  expect(session).toEqual([]);
});
