// The Staff and roles page in a real browser (design 06 §9.6, §13.3): an admin grants a role with a reason and the
// typed word, revokes it again, and a server refusal keeps the dialog. The staff API is a stand-in
// (fake-people-api.ts).
import { en, expect, expectAccessible, test } from './fixtures';
import { openSignedIn } from './rpc-stub';
import { fakePeopleApi, LINA, MAYA, OMAR } from './fake-people-api';

const t = (key: string, values: Record<string, string> = {}) =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replace(`{{${name}}}`, value),
    en(`console.staff.${key}`),
  );
const moderator = t('role.moderator');
const REASON = 'Signed the confidentiality commitment.';

test('an admin grants a role after typing GRANT, then revokes it', async ({ page }) => {
  const api = await fakePeopleApi(page, ['admin']);
  await openSignedIn(page, '/staff');
  const table = page.getByRole('table', { name: t('caption') });
  await expect(table.getByRole('row')).toHaveCount(3); // the header, Lina and Omar
  const omar = table.getByRole('row').filter({ hasText: OMAR.display_name });
  await expect(omar.getByRole('cell').last()).toHaveText(t('mfa.yes'));
  await expectAccessible(page);

  const grant = page.getByRole('region', { name: t('grant.title') });
  await grant.getByRole('textbox', { name: en('console.sanctions.search.query') }).fill('Maya');
  await grant.getByRole('button', { name: en('console.sanctions.search.submit') }).click();
  await grant
    .getByRole('button', {
      name: en('console.sanctions.search.choose').replace('{{name}}', MAYA.display_name),
    })
    .click();
  await grant.getByRole('button', { name: t('grant.button') }).click();

  const granting = page.getByRole('dialog', {
    name: t('grant.dialogTitle', { role: moderator, name: MAYA.display_name }),
  });
  await granting.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
  const confirm = granting.getByRole('button', { name: t('grant.confirm') });
  await expect(confirm).toBeDisabled(); // until the word is typed
  await granting
    .getByRole('textbox', { name: en('console.reason.typeToConfirm').replace('{{word}}', 'GRANT') })
    .fill('GRANT');
  await expectAccessible(page);
  await confirm.click();
  await expect(page.getByRole('status')).toContainText(
    t('grant.done', { name: MAYA.display_name, role: moderator }),
  );
  await expect(table.getByRole('row')).toHaveCount(4);
  expect(api.roles(MAYA.user_id)).toEqual(['moderator']);
  expect(api.calls.find((c) => c.name === 'admin_grant_role')?.args).toEqual({
    p_user_id: MAYA.user_id,
    p_role: 'moderator',
    p_reason: REASON,
  });

  const title = t('revoke.title', { role: moderator, name: MAYA.display_name });
  await table.getByRole('button', { name: title }).click();
  const revoking = page.getByRole('dialog', { name: title });
  await revoking.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
  await revoking.getByRole('button', { name: t('revoke.confirm') }).click();
  await expect(page.getByRole('status')).toContainText(
    t('revoke.done', { name: MAYA.display_name, role: moderator }),
  );
  await expect(table.getByRole('row')).toHaveCount(3);
  expect(api.roles(MAYA.user_id)).toEqual([]);
  await expectAccessible(page);
});

test('a refused revoke keeps the dialog, its reason and the role', async ({ page }) => {
  const api = await fakePeopleApi(page, ['admin']);
  await openSignedIn(page, '/staff');
  const title = t('revoke.title', { role: t('role.admin'), name: LINA.display_name });
  await page.getByRole('button', { name: title }).click();
  const dialog = page.getByRole('dialog', { name: title });
  const reason = dialog.getByRole('textbox', { name: en('console.reason.label') });
  await reason.fill(REASON);
  await dialog.getByRole('button', { name: t('revoke.confirm') }).click();
  await expect(dialog.getByRole('alert')).toContainText(en('errors.last_admin'));
  await expect(reason).toHaveValue(REASON);
  expect(api.roles(LINA.user_id)).toEqual(['admin']);
  expect(api.roles(OMAR.user_id)).toEqual(['moderator']);
  await expectAccessible(page);
});

test('a moderator is refused the staff list', async ({ page }) => {
  await fakePeopleApi(page, ['moderator']);
  await openSignedIn(page, '/staff');
  await expect(page.getByRole('alert')).toContainText(en('errors.forbidden'));
  await expect(page.getByRole('table', { name: t('caption') })).toHaveCount(0);
  await expectAccessible(page);
});
