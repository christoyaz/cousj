// The code box of a refused dialog (design 06 §8.2, B20) against the real sign-in: the seeded moderator, a real
// second factor, the real server for the retry. Only the first refusal is stood in, since a signed-in session
// cannot be made to owe its code again from outside. Run as overview.stack.spec.ts is.
import { en, expect, test } from '../e2e/fixtures';
import { freshCode, signInAsStaff } from './totp-sign-in';

const secrets = new Map<string, string>();
const REASON = 'Checking the complaint about this chat.';

test('a refused dialog takes the code and keeps the reason', async ({ page }) => {
  await signInAsStaff(page, { persona: 'moderator', totpSecrets: secrets });
  await page.route(
    '**/rest/v1/rpc/admin_get_report_conversation',
    (route) =>
      route.fulfill({
        status: 401,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'PT401',
          message: 'mfa_required',
          details: null,
          hint: 'errors.mfa_required',
        }),
      }),
    { times: 1 },
  );
  await page
    .getByRole('navigation')
    .getByRole('link', { name: en('console.reports.title') })
    .click();
  // The seed's report on the chat with Karim, taken by this moderator (02 §12.1).
  await page
    .getByRole('row', { name: /Karim Haddad/ })
    .getByRole('link')
    .click();
  await page.getByRole('button', { name: en('console.reports.conversation.view') }).click();
  const dialog = page.getByRole('dialog');
  const reason = dialog.getByRole('textbox', { name: en('console.reason.label') });
  await reason.fill(REASON);
  const confirm = dialog.getByRole('button', { name: en('console.reports.conversation.view') });
  await confirm.click();

  const box = dialog.getByRole('textbox', { name: en('console.stepup.code') });
  const key = secrets.get('lina.fares') ?? '';
  await box.fill(await freshCode(page, key));
  await dialog.getByRole('button', { name: en('console.stepup.verify') }).click();
  await expect(dialog.getByRole('status')).toHaveText(en('console.stepup.done'));
  await expect(reason).toHaveValue(REASON);
  await expect(page).not.toHaveURL(/\/(mfa|login)/);

  await confirm.click();
  await expect(
    page.getByRole('list', { name: en('console.reports.conversation.list') }),
  ).toBeVisible();
});
