// The Members pages in a real browser (design 06 §9.5, §13.3): find a member by name or by e-mail, open them, and
// read the blocks; a moderator sees no e-mail. The staff API is a stand-in (fake-people-api.ts).
import { en, expect, expectAccessible, test } from './fixtures';
import { openSignedIn } from './rpc-stub';
import { fakePeopleApi, MAYA, MAYA_EMAIL, MAYA_REPORT, PAST_REASON } from './fake-people-api';

const title = (key: string) => en(`console.users.${key}`);

test('a moderator finds a member by name and reads their page, without the e-mail', async ({
  page,
}) => {
  const api = await fakePeopleApi(page, ['moderator']);
  await openSignedIn(page, '/users');
  await expect(page.getByRole('heading', { level: 1, name: title('title') })).toBeVisible();
  const search = page.getByRole('form', { name: title('search.title') });
  const query = search.getByRole('textbox', { name: title('search.query') });
  const submit = search.getByRole('button', { name: title('search.submit') });

  // Two characters are refused on the page, before any call (the server counts every search).
  await query.fill('Ma');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(title('search.tooShort'));
  expect(api.calls.filter((c) => c.name === 'admin_search_users')).toEqual([]);

  await query.fill('Maya');
  await submit.click();
  const results = page.getByRole('list', { name: title('search.results') });
  await expect(results.getByRole('listitem')).toHaveCount(1);
  // The query stays out of the address (R-5).
  await expect(page).toHaveURL('/users');
  await expectAccessible(page);

  await results.getByRole('link', { name: MAYA.display_name }).click();
  await expect(page).toHaveURL(`/users/${MAYA.user_id}`);
  await expect(page.getByRole('heading', { level: 1, name: MAYA.display_name })).toBeVisible();
  const block = (key: string) => page.getByRole('region', { name: title(`block.${key}`) });
  await expect(block('sanctions')).toContainText(PAST_REASON);
  await expect(block('reports').getByRole('link')).toHaveAttribute(
    'href',
    `/reports/${MAYA_REPORT}`,
  );
  await expect(block('identity')).toContainText(title('notGiven'));
  // No e-mail row at all, not only no address.
  await expect(block('identity').getByText(title('row.email'), { exact: true })).toHaveCount(0);
  await expect(page.getByText(MAYA_EMAIL)).toHaveCount(0);
  await expect(block('verified')).toContainText(
    title('verified.since').replace('{{date}}', '9 Nov 2026'),
  );
  await expect(
    block('reliability')
      .locator('dl')
      .filter({ hasText: title('reliability.noShows') }),
  ).toHaveText(`${title('reliability.noShows')}1`);
  await expectAccessible(page);
});

test('an admin finds a member by e-mail address and sees it on their page', async ({ page }) => {
  const api = await fakePeopleApi(page, ['admin']);
  await openSignedIn(page, '/users');
  const search = page.getByRole('form', { name: title('search.title') });
  await search
    .getByRole('combobox', { name: title('search.mode') })
    .selectOption({ label: title('search.email') });
  await search.getByRole('textbox', { name: title('search.query') }).fill(MAYA_EMAIL);
  await search.getByRole('button', { name: title('search.submit') }).click();
  await page.getByRole('link', { name: MAYA.display_name }).click();
  await expect(page.getByRole('region', { name: title('block.identity') })).toContainText(
    MAYA_EMAIL,
  );
  expect(api.calls.find((c) => c.name === 'admin_search_users')?.args).toEqual({
    p_mode: 'email',
    p_query: MAYA_EMAIL,
  });
  await expectAccessible(page);
});

test('an id no member has says so', async ({ page }) => {
  await fakePeopleApi(page, ['moderator']);
  await openSignedIn(page, '/users/00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('alert')).toHaveText(title('detail.notFound'));
  await expectAccessible(page);
});
