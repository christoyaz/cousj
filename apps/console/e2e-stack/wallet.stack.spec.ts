// The Wallet page on the real local stack (design 06 §9.15; B87): it shows whether paid rides are on, read by the
// server's own admin_list_settings. A stand-in server cannot show that the page asks the group the row is really in.
// Fictitious personas. Run after `pnpm demo:reset --target local`.
import { en, expect, expectAccessible, test } from '../e2e/fixtures';
import { assertLocal, signInAsStaff } from './totp-sign-in';

test('the seeded admin reads that paid rides are off', async ({ page }) => {
  await signInAsStaff(page, { persona: 'admin', totpSecrets: new Map() });
  assertLocal(page.url());
  await page
    .getByRole('navigation')
    .getByRole('link', { name: en('console.wallet.title') })
    .click();
  await expect(page.getByRole('heading', { name: en('console.wallet.title') })).toBeVisible();
  await expect(page.getByText(en('console.wallet.state.off'))).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expectAccessible(page);
});
