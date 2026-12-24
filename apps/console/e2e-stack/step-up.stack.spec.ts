// The code box of a refused dialog (design 06 §8.2, B20) against the real sign-in: the seeded moderator, a real
// second factor, the real server for the retry. Only the refusals are stood in, since a signed-in session cannot
// be made to owe its code again from outside. Run as overview.stack.spec.ts is.
import { en, expect, test } from '../e2e/fixtures';
import { freshCode, signInAsStaff } from './totp-sign-in';

const secrets = new Map<string, string>();
const REASON = 'Checking the complaint about this chat.';

test('a refused dialog takes the code and keeps the reason', async ({ page }) => {
  await signInAsStaff(page, { persona: 'moderator', totpSecrets: secrets });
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
  // The session is owed its code, as far as the page can tell: the read and the counts are refused until the code
  // is accepted, so the re-reads the console makes meanwhile are refused too.
  let owes = true;
  for (const name of ['admin_get_report_conversation', 'admin_overview']) {
    await page.route(`**/rest/v1/rpc/${name}`, (route) =>
      owes
        ? route.fulfill({
            status: 403,
            headers: { 'access-control-allow-origin': '*' },
            contentType: 'application/json',
            body: JSON.stringify({
              code: 'PT403',
              message: 'mfa_required',
              details: null,
              hint: 'errors.mfa_required',
            }),
          })
        : route.fallback(),
    );
  }
  const dialog = page.getByRole('dialog');
  const reason = dialog.getByRole('textbox', { name: en('console.reason.label') });
  await reason.fill(REASON);
  const confirm = dialog.getByRole('button', { name: en('console.reports.conversation.view') });
  await confirm.click();

  const box = dialog.getByRole('textbox', { name: en('console.stepup.code') });
  const key = secrets.get('lina.fares') ?? '';
  await box.fill(await freshCode(page, key));
  // Longer than a refused read's one retry: the dialog is still there.
  await page.waitForTimeout(2500);
  await dialog.getByRole('button', { name: en('console.stepup.verify') }).click();
  await expect(dialog.getByRole('status')).toHaveText(en('console.stepup.done'));
  await expect(reason).toHaveValue(REASON);
  await expect(page).not.toHaveURL(/\/(mfa|login)/);
  owes = false;

  await confirm.click();
  await expect(
    page.getByRole('list', { name: en('console.reports.conversation.list') }),
  ).toBeVisible();
});
