// The Audit log page in a real browser (design 06 §9.11, §13.3): an admin filters the trail and opens a row; the diff
// is drawn as text, nothing is kept in the address, and the page passes axe with no CSP violation. The staff API is a
// stand-in (rpc-stub.ts), so the spec does not wait for the console's sign-in. Fictitious data only (09 §4.6).
import { en, expect, expectAccessible, test } from './fixtures';
import { bootAnswer, ok, refuse, serveRpc } from './rpc-stub';

const ADMIN = {
  user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b',
  display_name: 'Joseph Chahine',
  roles: ['admin'],
};
const AT = '2026-12-23T08:00:00+00:00';
const REPORT = 'a1111111-1111-4111-8111-111111111111';
const MARKUP = '<img src=x onerror="document.title=\'pwned\'">';
const ROW = {
  id: 1,
  at: AT,
  actor: { user_id: ADMIN.user_id, display_name: ADMIN.display_name },
  action: 'report.dismiss',
  entity: 'report',
  entity_id: REPORT,
  reason: 'No breach of the charter.',
  diff: { status: ['in_review', 'dismissed'], note: MARKUP },
  withheld: false,
};

test('an admin filters the audit log and reads one entry', async ({ page }) => {
  const calls = await serveRpc(page, (name) => {
    const boot = bootAnswer(name, ADMIN);
    if (boot !== undefined) return boot;
    if (name === 'admin_list_audit') return ok({ rows: [ROW], next_cursor: null });
    if (name === 'admin_list_staff') return ok([]);
    return refuse('not_found', 404);
  });
  await page.goto('/audit');
  const table = page.getByRole('table', { name: en('console.auditLog.title') });
  await expect(table.getByRole('row')).toHaveCount(2);
  await expectAccessible(page);

  await page
    .getByRole('combobox', { name: en('console.auditLog.filter.action') })
    .selectOption('report.');
  await page.getByRole('button', { name: en('console.auditLog.filter.apply') }).click();
  await expect
    .poll(() => calls.filter((c) => c.name === 'admin_list_audit').at(-1)?.args['p_filter'])
    .toEqual({ action: 'report.' });
  await expect(page).toHaveURL(/\/audit$/);

  await table.getByRole('button').click();
  const sheet = page.getByRole('dialog', { name: en('console.auditLog.detail.title') });
  await expect(sheet).toContainText('<img src=x');
  await expect(sheet.locator('img')).toHaveCount(0);
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
});
