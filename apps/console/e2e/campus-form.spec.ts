// The campus create and edit form in a real browser (design 06 §9.7, §13.3): what each save sends, the typed word for
// a long move, the read-only view of a moderator, a save another person beat, and the whole flow with the keyboard.
// The staff API is a stand-in (fake-campus-api.ts).
import type { Page } from '@playwright/test';
import { en, expect, expectAccessible, test } from './fixtures';
import { fakeCampusApi } from './fake-campus-api';
import { openSignedIn, type Call } from './rpc-stub';

const t = (key: string) => en(`console.campuses.${key}`);
const REASON = 'A fictitious reason for this change.';
const CFDSS = '/campuses/00000000-0000-4000-8000-0000000000c2';
// CST has no outline, so its point can move anywhere in the country.
const CST_ID = '00000000-0000-4000-8000-0000000000c1';

const field = (page: Page, name: string) =>
  page.getByRole('textbox', { name: t(`field.${name}`), exact: true });
const button = (page: Page, key: string) => page.getByRole('button', { name: t(key), exact: true });
const saves = (calls: Call[]) => calls.filter((call) => call.name === 'admin_upsert_campus');

async function confirm(page: Page, title: string) {
  const dialog = page.getByRole('dialog', { name: title });
  await dialog.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
  await dialog.getByRole('button', { name: title, exact: true }).click();
}

test('an admin creates a campus, which is stored closed', async ({ page }) => {
  const calls = await fakeCampusApi(page, ['admin']);
  await openSignedIn(page, '/campuses');
  await page.getByRole('link', { name: t('add') }).click();
  await expect(page.getByRole('heading', { level: 1, name: t('newTitle') })).toBeVisible();
  await expect(button(page, 'create')).toHaveAttribute('aria-disabled', 'true');
  await expect(button(page, 'create')).toHaveAccessibleDescription(t('off.invalid'));
  await field(page, 'code').fill('ctt');
  await expect(field(page, 'code')).toHaveAttribute('aria-invalid', 'true');
  await expect(field(page, 'code')).toHaveAccessibleDescription(t('problem.code'));
  await expectAccessible(page);

  await field(page, 'code').fill('CTT');
  await field(page, 'name').fill('Test Campus');
  await field(page, 'shortName').fill('Test');
  await field(page, 'aliases').fill('TT, TTT');
  await field(page, 'address').fill('Another fictitious street');
  await field(page, 'latitude').fill('33.9');
  await field(page, 'longitude').fill('35.6');
  await button(page, 'create').click();
  await expect(page.getByRole('dialog')).toContainText(t('createWarning'));
  await expectAccessible(page);
  await confirm(page, t('saveAction'));

  await expect(page.getByRole('status')).toHaveText(t('saved'));
  await expect(page).toHaveURL(/\/campuses\/00000000-0000-4000-8000-0000000000c9$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Test' })).toBeVisible();
  await expect(button(page, 'openAction')).toBeVisible();
  expect(saves(calls).map((call) => call.args)).toEqual([
    {
      p_campus: {
        code: 'CTT',
        name: 'Test Campus',
        short_name: 'Test',
        aliases: ['TT', 'TTT'],
        address: 'Another fictitious street',
        location: { type: 'Point', coordinates: [35.6, 33.9] },
        sort: 0,
      },
      p_expected_updated_at: null,
      p_reason: REASON,
    },
  ]);
});

test('a save sends only what changed, and a move over 500 m asks for the word MOVE', async ({
  page,
}) => {
  const calls = await fakeCampusApi(page, ['admin']);
  await openSignedIn(page, `/campuses/${CST_ID}`);
  await expect(field(page, 'code')).toHaveAttribute('readonly', '');
  await expect(button(page, 'save')).toHaveAccessibleDescription(t('off.nothing'));
  await field(page, 'name').fill('Science Campus');
  await expect(button(page, 'openAction')).toHaveAccessibleDescription(t('saveFirst'));
  await button(page, 'save').click();
  await confirm(page, t('saveAction'));
  await expect(page.getByRole('status')).toHaveText(t('saved'));

  await field(page, 'latitude').fill('33.9');
  await button(page, 'save').click();
  const dialog = page.getByRole('dialog', { name: t('saveAction') });
  await expect(dialog).toContainText(t('moveWarning'));
  await dialog.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
  const send = dialog.getByRole('button', { name: t('saveAction'), exact: true });
  await expect(send).toBeDisabled();
  await dialog
    .getByRole('textbox', { name: en('console.reason.typeToConfirm').replace('{{word}}', 'MOVE') })
    .fill('MOVE');
  await expectAccessible(page);
  await send.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status')).toHaveText(t('saved'));
  expect(saves(calls).map((call) => call.args)).toEqual([
    {
      p_campus: { id: CST_ID, name: 'Science Campus' },
      p_expected_updated_at: '2026-12-22T08:00:00+00:00',
      p_reason: REASON,
    },
    {
      p_campus: { id: CST_ID, location: { type: 'Point', coordinates: [35.56, 33.9] } },
      p_expected_updated_at: '2026-12-23T00:00:01+00:00',
      p_reason: REASON,
    },
  ]);
});

test('a moderator reads the form and is offered no change', async ({ page }) => {
  await fakeCampusApi(page, ['moderator']);
  await openSignedIn(page, CFDSS);
  await expect(field(page, 'name')).toHaveValue('Law and Social Sciences Campus');
  for (const name of ['name', 'shortName', 'latitude', 'longitude']) {
    await expect(field(page, name)).toHaveAttribute('readonly', '');
  }
  for (const key of ['save', 'closeAction', 'useCircle']) {
    await expect(button(page, key)).toHaveCount(0);
  }
  await expectAccessible(page);
});

test('a save someone else beat is refused, and the newer version is shown', async ({ page }) => {
  const api = await fakeCampusApi(page, ['admin']);
  await openSignedIn(page, CFDSS);
  await field(page, 'name').fill('Law Campus');
  api.otherSave('00000000-0000-4000-8000-0000000000c2', { name: 'Faculty of Law' });
  await button(page, 'save').click();
  await confirm(page, t('saveAction'));
  await expect(page.getByRole('alert')).toHaveText(t('conflict'));
  await expect(field(page, 'name')).toHaveValue('Faculty of Law');
});

test('the keyboard alone saves a change, and the focus returns to the button', async ({ page }) => {
  const calls = await fakeCampusApi(page, ['admin']);
  await openSignedIn(page, CFDSS);
  await field(page, 'name').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Law Campus');
  const save = button(page, 'save');
  for (let presses = 0; presses < 20; presses += 1) {
    if (await save.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(save).toBeFocused();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: t('saveAction') });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(save).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('textbox', { name: en('console.reason.label') })).toBeFocused();
  await page.keyboard.type(REASON);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: t('saveAction') })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText(t('saved'));
  await expect(save).toBeFocused();
  expect(saves(calls)).toHaveLength(1);
});
