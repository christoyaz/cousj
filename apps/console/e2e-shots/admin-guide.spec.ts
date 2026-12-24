// Takes the ten screenshots of the administrator guide from the demo seed (supabase/seed, fictitious personas only):
// signed in as the seeded moderator and admin. Run by `pnpm docs:screenshots`, which resets the demo data first. It
// takes one report (as the moderator) and confirms nothing else: every dialog is photographed and closed.
import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { signInAsStaff } from '../e2e-stack/totp-sign-in';
import { en, expect, test } from '../e2e/fixtures';

const OUT = fileURLToPath(new URL('../../../docs/ag/img/', import.meta.url));
const REASON = 'Asked a rider for cash on top of the share.';

/** A picture of the page once it has stopped loading; `whole` takes all of it, not only the window. */
async function shoot(page: Page, name: string, { whole = false } = {}) {
  await expect(page.getByRole('main').getByText(/^Loading/)).toHaveCount(0);
  await page.mouse.move(0, 0);
  await page.screenshot({
    path: `${OUT}${name}.png`,
    fullPage: whole,
    animations: 'disabled',
    caret: 'hide',
  });
}

const section = (page: Page, key: string) =>
  page.getByRole('navigation').getByRole('link', { name: en(key) });

test('the moderator’s pages: overview, reports, contests and members', async ({ page }) => {
  await signInAsStaff(page, { persona: 'moderator', totpSecrets: new Map() });
  await expect(
    page.getByRole('table', { name: en('console.overview.campuses.caption') }),
  ).toBeVisible();
  await shoot(page, '03-overview');

  // The unassigned queue, through the Overview: the unfiltered one also lists a teacher (students only, S0-18).
  await page
    .getByRole('list', { name: en('console.overview.needs.title') })
    .getByRole('link', { name: /no one assigned/i })
    .click();
  await expect(page).toHaveURL('/reports?status=open&assigned=unassigned');
  const reports = page.getByRole('table', { name: en('console.reports.title') });
  const cash = reports
    .getByRole('row')
    .filter({ hasText: en('console.reports.category.asked_for_cash_or_fare') });
  await expect(cash).toHaveCount(1);
  await expect(reports.getByRole('row')).toHaveCount(2); // the header and one student's report
  await shoot(page, '03-reports-queue');

  await cash.getByRole('link').first().click();
  await page.getByRole('button', { name: en('console.reports.action.take') }).click();
  const warning = page.getByRole('region', { name: en('console.reports.sanction.title') });
  const warn = warning.getByRole('button', { name: en('console.sanctions.button.warn') });
  await expect(warn).toBeEnabled();
  await expect(
    page
      .getByRole('region', { name: en('console.audit.title') })
      .getByRole('listitem')
      .first(),
  ).toContainText(en('console.audit.action.report.assign'));
  await shoot(page, '03-report-detail', { whole: true });

  await warn.click();
  const dialog = page.getByRole('dialog', { name: en('console.sanctions.button.warn') });
  await dialog.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
  await shoot(page, '03-warn-dialog');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await section(page, 'console.contests.title').click();
  const contests = page.getByRole('table', { name: en('console.contests.caption') });
  await expect(contests.getByRole('link').first()).toBeVisible();
  await shoot(page, '04-contests-queue');
  await contests.getByRole('link').first().click();
  await expect(page).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await shoot(page, '04-contest-detail', { whole: true });

  await section(page, 'console.shell.nav.users').click();
  await page.getByRole('textbox', { name: en('console.users.search.query') }).fill('Zeina Mansour');
  await page.getByRole('button', { name: en('console.users.search.submit') }).click();
  const results = page.getByRole('list', { name: en('console.users.search.results') });
  await expect(results.getByRole('listitem')).toHaveCount(1);
  await shoot(page, '05-members-search');
  await results.getByRole('link').click();
  await expect(
    page.getByRole('region', { name: en('console.users.block.identity') }),
  ).toBeVisible();
  await shoot(page, '05-member-page', { whole: true });
});

test('the admin’s pages: staff and roles', async ({ page }) => {
  await signInAsStaff(page, { persona: 'admin', totpSecrets: new Map() });
  await section(page, 'console.staff.title').click();
  await expect(page.getByRole('table', { name: en('console.staff.caption') })).toBeVisible();
  await shoot(page, '09-staff-roles');

  const grant = page.getByRole('region', { name: en('console.staff.grant.title') });
  await grant.getByRole('textbox', { name: en('console.sanctions.search.query') }).fill('Maya');
  await grant.getByRole('button', { name: en('console.sanctions.search.submit') }).click();
  await grant
    .getByRole('button', {
      name: en('console.sanctions.search.choose').replace('{{name}}', 'Maya Khoury'),
    })
    .click();
  await grant.getByRole('button', { name: en('console.staff.grant.button') }).click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('textbox', { name: en('console.reason.label') })
    .fill('Signed the confidentiality commitment.');
  await dialog
    .getByRole('textbox', {
      name: en('console.reason.typeToConfirm').replace('{{word}}', 'GRANT'),
    })
    .fill('GRANT');
  await shoot(page, '09-grant-dialog');
  await page.keyboard.press('Escape');
});
