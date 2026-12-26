// Demo scene DS-08's console half on the demo seed, signed in for real (docs/presentation/demo-script.md): Maya's
// report on the driver of her past ride, the Overview's row, the queue, the frozen evidence, Take, Warn with a reason,
// and the warning in the report's Audit trail. Maya files it on her phone in the demo; here the same create_report is
// called as her in the local database. It adds one report, so this file sorts after overview.stack.spec.ts, which
// counts the seed's own. Run after `pnpm demo:reset --target local`.
import { execFileSync } from 'node:child_process';
import { en, expect, expectAccessible, test } from '../e2e/fixtures';
import { assertLocal, signInAsStaff } from './totp-sign-in';

const MAYA = '5b000000-0000-4000-8000-000000000002';
const RAMI = '5b000000-0000-4000-8000-000000000018';
// Its own words: the seed's open cash report has a note of its own.
const NOTE = 'He wanted cash in hand for the fuel.';
const REASON = 'Asked a rider for cash on top of the share.';

/** The report as the app files it, from Maya's past ride's chat (06 §9.3: the evidence is the server's). */
function fileAsMaya(consoleUrl: string): void {
  assertLocal(consoleUrl);
  execFileSync(
    'docker',
    [
      ...['exec', 'supabase_db_cousj', 'psql', '-U', 'postgres', '-d', 'postgres'],
      ...['-v', 'ON_ERROR_STOP=1', '-qc'],
      `begin;
select set_config('request.jwt.claims', '{"sub": "${MAYA}", "role": "authenticated"}', true);
set local role authenticated;
select public.create_report('member', '${RAMI}', 'asked_for_cash_or_fare', 'chat', '${NOTE}', true,
  gen_random_uuid());
commit;`,
    ],
    { timeout: 30_000, stdio: ['ignore', 'ignore', 'pipe'] },
  );
}

test('DS-08: the moderator takes Maya’s report, reads the evidence, warns, and the trail shows it', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signInAsStaff(page, { persona: 'moderator', totpSecrets: new Map() });
  fileAsMaya(page.url());

  // The session lives in memory, so the console is moved through its own links, never reloaded.
  const needs = page.getByRole('list', { name: en('console.overview.needs.title') });
  await page
    .getByRole('navigation')
    .getByRole('link', { name: en('console.overview.title') })
    .click();
  await needs
    .getByRole('link')
    .filter({ hasText: /report/i })
    .first()
    .click();
  const table = page.getByRole('table', { name: en('console.reports.title') });
  const rows = table
    .getByRole('row')
    .filter({ hasText: 'Maya Khoury' })
    .filter({ hasText: 'Rami' });
  await expect(page).toHaveURL('/reports?status=open&assigned=unassigned');
  // Oldest first: the seed's open cash report, then Maya's, just filed.
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table.getByRole('row').nth(2)).toContainText('Maya Khoury');
  await expect(rows).toHaveCount(1);
  await expectAccessible(page);
  await expect(rows).toContainText(en('console.reports.category.asked_for_cash_or_fare'));
  await rows.getByRole('link').first().click();
  // This report and no other: the reporter's note, the driver, and the line of their chat.
  const report = page.getByRole('region', { name: en('console.reports.detail.report') });
  await expect(report).toContainText(NOTE);
  await expect(report).toContainText('Maya Khoury');
  await expect(report).toContainText('Rami Kassab');

  const evidence = page.getByRole('region', { name: en('console.reports.detail.evidence') });
  await expect(evidence).toContainText('Please bring some cash on top of the share for the fuel');
  await expectAccessible(page);
  await page.getByRole('button', { name: en('console.reports.action.take') }).click();
  await expect(
    page.getByText(en('console.reports.status.in_review'), { exact: true }),
  ).toBeVisible();

  await expect(report).toContainText('Lina Fares'); // taken: assigned to the moderator

  const warning = page.getByRole('region', { name: en('console.reports.sanction.title') });
  await warning.getByRole('button', { name: en('console.sanctions.button.warn') }).click();
  const dialog = page.getByRole('dialog', { name: en('console.sanctions.button.warn') });
  await dialog.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
  await dialog.getByRole('button', { name: en('console.sanctions.confirm.warn') }).click();

  await expect(page.getByText(en('console.reports.sanction.done'))).toBeVisible();
  await expect(
    page.getByText(en('console.reports.status.actioned'), { exact: true }),
  ).toBeVisible();
  const entries = page
    .getByRole('region', { name: en('console.audit.title') })
    .getByRole('list', { name: en('console.audit.list') })
    .getByRole('listitem');
  await expect(entries.first()).toContainText(en('console.audit.action.moderation.warn'));
  await expect(entries.first()).toContainText(REASON);
  await expect(entries.first()).toContainText('Lina Fares');
  await expectAccessible(page);
});
