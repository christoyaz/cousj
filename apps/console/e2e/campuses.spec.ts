// The Campuses list in a real browser (design 06 §9.7, §13.3): every campus in the server's order, closed ones
// included, with its counts and no coordinate. The staff API is a stand-in (fake-campus-api.ts).
import { en, expect, expectAccessible, test } from './fixtures';
import { fakeCampusApi } from './fake-campus-api';

const t = (key: string) => en(`console.campuses.${key}`);

test('a moderator reads every campus, the closed one too, with its counts', async ({ page }) => {
  await fakeCampusApi(page, ['moderator']);
  await page.goto('/campuses');
  await expect(page.getByRole('heading', { level: 1, name: t('title') })).toBeVisible();
  const table = page.getByRole('table', { name: t('caption') });
  await expect(table.getByRole('columnheader')).toHaveText(
    ['code', 'campus', 'state', 'trips', 'series', 'pins', 'gates', 'area'].map((column) =>
      t(`col.${column}`),
    ),
  );
  const rows = table.getByRole('row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1).getByRole('rowheader')).toHaveText('CST');
  await expect(rows.nth(1).getByRole('cell')).toHaveText([
    'CST Mar RoukozScience and Technology Campus',
    t('open'),
    '12',
    '3',
    '2',
    '4',
    t('area.outline'),
  ]);
  await expect(rows.nth(2).getByRole('rowheader')).toHaveText('CFDSS');
  await expect(rows.nth(2).getByRole('cell')).toHaveText([
    'Abed HuvelinLaw and Social Sciences Campus',
    t('closed'),
    '0',
    '0',
    '0',
    '0',
    t('area.fallback'),
  ]);
  // Not in the text, nor in an attribute.
  expect(await page.locator('body').innerHTML()).not.toMatch(/35\.5\d|33\.8\d/);
  await expectAccessible(page);
});

test('a caller the server refuses sees its sentence and no table', async ({ page }) => {
  await fakeCampusApi(page, null);
  await page.goto('/campuses');
  await expect(page.getByRole('alert')).toContainText(en('errors.forbidden'));
  await expect(page.getByRole('table', { name: t('caption') })).toHaveCount(0);
  await expectAccessible(page);
});
