// A suspension and its lift in a real browser (design 06 §9.3, §9.5, §13.3): no confirmation without the category the
// member is shown (S0-82), what each write sends, and the member page showing the new state. The staff API is a
// stand-in (fake-people-api.ts).
import type { Page } from '@playwright/test';
import { en, expect, expectAccessible, test } from './fixtures';
import { fakePeopleApi, MAYA, SUSPENSION_ID } from './fake-people-api';
import { openSignedIn } from './rpc-stub';

const t = (key: string) => en(`console.sanctions.${key}`);
const REASON = 'Two riders reported unsafe driving.';

const fillReason = (page: Page, title: string) =>
  page
    .getByRole('dialog', { name: title })
    .getByRole('textbox', { name: en('console.reason.label') })
    .fill(REASON);

test('a moderator suspends a member with a category, then lifts the suspension', async ({
  page,
}) => {
  const api = await fakePeopleApi(page, ['moderator']);
  await openSignedIn(page, `/users/${MAYA.user_id}`);
  const lift = page.getByRole('button', { name: t('lift.button') });
  await expect(page.getByRole('heading', { level: 1, name: MAYA.display_name })).toBeVisible();
  await expect(lift).toHaveCount(0);

  await page.getByRole('radio', { name: t('step.suspend_7d') }).check();
  await page.getByRole('button', { name: t('button.suspend_7d') }).click();
  const dialog = page.getByRole('dialog', { name: t('button.suspend_7d') });
  const confirm = dialog.getByRole('button', { name: t('confirm.suspend') });
  await fillReason(page, t('button.suspend_7d'));
  const categories = dialog.getByRole('group', { name: t('category.legend') }).getByRole('radio');
  await expect(categories).toHaveCount(5);
  for (const radio of await categories.all()) await expect(radio).not.toBeChecked();
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('radio', { name: t('category.unsafeDriving') }).check();
  await expectAccessible(page);
  await confirm.click();

  await expect(dialog).toBeHidden();
  // The member page also shows the audit trail's own status line, so pick the one that carries the result.
  await expect(page.getByRole('status').filter({ hasText: t('done.suspend') })).toBeVisible();
  await expect(lift).toBeVisible();
  await expectAccessible(page);

  await lift.click();
  await fillReason(page, t('lift.title'));
  await page
    .getByRole('dialog')
    .getByRole('button', { name: t('lift.confirm') })
    .click();
  await expect(
    page.getByRole('status').filter({
      hasText: t('lift.done').replace('{{status}}', en('console.sanctions.status.active')),
    }),
  ).toBeVisible();
  await expect(lift).toHaveCount(0);

  const writes = api.calls.filter((call) =>
    ['admin_apply_sanction', 'admin_lift_sanction'].includes(call.name),
  );
  expect(writes.map((call) => [call.name, call.args])).toEqual([
    [
      'admin_apply_sanction',
      expect.objectContaining({
        p_user_id: MAYA.user_id,
        p_action: 'suspend_7d',
        p_reason: REASON,
        p_reason_code: 'unsafe_driving',
        p_report_ids: [],
      }),
    ],
    [
      'admin_lift_sanction',
      expect.objectContaining({ p_moderation_action_id: SUSPENSION_ID, p_reason: REASON }),
    ],
  ]);
});
