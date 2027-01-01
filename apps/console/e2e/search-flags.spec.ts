// The page of members who search unusually often in a real browser (08 V-10). The staff API is a stand-in
// (rpc-stub.ts). Fictitious data only.
import { en, expect, expectAccessible, test } from './fixtures';
import { bootAnswer, ok, openSignedIn, refuse, serveRpc } from './rpc-stub';

const t = (key: string) => en(`console.searchFlags.${key}`);
const STAFF = {
  user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b',
  display_name: 'Joseph Chahine',
  roles: ['moderator'],
};
const MEMBER = '00000000-0000-4000-8000-0000000000a1';

test('a moderator reads who searched unusually often', async ({ page }) => {
  await serveRpc(page, (name) => {
    const boot = bootAnswer(name, STAFF);
    if (boot !== undefined) return boot;
    if (name === 'admin_list_search_flags') {
      return ok({
        day: '2026-12-31',
        threshold: 150,
        total: 1,
        rows: [{ user_id: MEMBER, display_name: 'Maya Khoury', searches: 412 }],
      });
    }
    return refuse('not_found', 404);
  });
  await openSignedIn(page, '/search-flags');
  await expect(page.getByRole('heading', { level: 1, name: t('title') })).toBeVisible();
  const table = page.getByRole('table', { name: t('caption') });
  await expect(table.getByRole('cell', { name: '412' })).toBeVisible();
  await expectAccessible(page);
});
