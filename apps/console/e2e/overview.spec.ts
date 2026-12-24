// The Overview in a real browser (design 06 §9.2, §13.3): what needs attention, overdue first, the campuses table
// and the campus filter, which stays out of the address (R-5). The staff API is a stand-in (fake-contests-api.ts).
import { en, expect, expectAccessible, test } from './fixtures';
import { openSignedIn } from './rpc-stub';
import { CAMPUS, fakeContestsApi } from './fake-contests-api';

const t = (key: string, count?: number) => {
  const text = en(`console.overview.${key}`);
  return count === undefined ? text : text.replace('{{count}}', String(count));
};

test('the moderator sees what needs them and narrows the campuses table', async ({ page }) => {
  const api = await fakeContestsApi(page);
  await openSignedIn(page, '/');
  await expect(page.getByRole('heading', { level: 1, name: t('title') })).toBeVisible();
  const needs = page.getByRole('list', { name: t('needs.title') }).getByRole('link');
  // Overdue first, then reports, then contests; a zero count has no row.
  await expect(needs).toHaveText([
    t('needs.reportsOverdue_one', 1),
    t('needs.reportsUnassigned_other', 2),
    t('needs.contestsOpen_other', 2),
  ]);
  await expect(needs.last()).toHaveAttribute('href', '/contests');
  const table = page.getByRole('table', { name: t('campuses.caption') });
  await expect(table.getByRole('row')).toHaveCount(3); // a campus with nothing stays listed
  await expect(table.getByRole('row').nth(1).getByRole('cell')).toHaveText([
    CAMPUS.short_name,
    '4',
    '6',
    '2',
  ]);
  await expect(needs.nth(0)).toHaveAttribute('href', '/reports?status=open');
  await expect(needs.nth(1)).toHaveAttribute('href', '/reports?status=open&assigned=unassigned');
  await expectAccessible(page);

  await page
    .getByRole('combobox', { name: en('console.campus.label') })
    .selectOption({ label: CAMPUS.short_name });
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table.getByRole('row').nth(1)).toContainText(CAMPUS.short_name);
  await expect(page).toHaveURL('/');
  expect(api.calls.findLast((c) => c.name === 'admin_overview')?.args).toEqual({
    p_campus_id: CAMPUS.id,
  });
  await expectAccessible(page);
});
