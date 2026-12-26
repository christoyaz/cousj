// Moderation in a real browser (design 06 §9.3, §13.3; demo scene DS-08, its console half): a moderator reads the
// queue, opens a report, takes it, and warns the reported member with a reason; the step shows in the report's Audit
// trail. Also dismiss, escalate and an admin's reopen and ban; a refusal shown as it came; and member text drawn
// inert with no coordinate on the page (06 §13.4). The staff API is a stand-in (fake-staff-api.ts), so the spec does
// not wait for the console's sign-in (B19); `auth.spec` covers that. Every page passes axe with no CSP violation.
import { en, expect, expectAccessible, test } from './fixtures';
import { openSignedIn } from './rpc-stub';
import {
  fakeStaffApi,
  LINA,
  MARKUP,
  MAYA_REPORT,
  OTHER_MODERATOR,
  RAMI,
  SARA,
  SEED_REPORT,
} from './fake-staff-api';

const REASON = 'Asked a rider for cash twice.';
const status = (key: string) => en(`console.reports.status.${key}`);

test('DS-08: the moderator takes Maya’s report, warns the member, and the Audit trail shows it', async ({
  page,
}) => {
  const api = await fakeStaffApi(page, ['moderator']);
  // The queue shows the open reports in the order the server sends (oldest first, 06 §9.3): the seed's, then Maya's.
  await openSignedIn(page, '/reports');
  const table = page.getByRole('table', { name: en('console.reports.title') });
  await expect(table.getByRole('row')).toHaveCount(3); // the header and two reports
  await expect(table.getByRole('row').nth(1)).toContainText(SARA.display_name);
  await expect(table.getByRole('row').nth(2)).toContainText(RAMI.display_name);
  await expectAccessible(page);

  await table.getByRole('row').nth(2).getByRole('link').click();
  await expect(page).toHaveURL(`/reports/${MAYA_REPORT}`);
  const evidence = page.getByRole('region', { name: en('console.reports.detail.evidence') });
  await expect(evidence).toContainText('The app already covers it.');
  await expect(page.getByRole('region', { name: en('console.audit.title') })).toContainText(
    en('console.audit.empty.report'),
  );
  await expectAccessible(page);

  // A report that is not taken offers no warning (06 §9.3: take → view evidence → warn).
  await expect(
    page.getByRole('region', { name: en('console.reports.sanction.title') }),
  ).toBeHidden();
  await page.getByRole('button', { name: en('console.reports.action.take') }).click();
  await expect(page.getByText(status('in_review'), { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: en('console.reports.action.release') }),
  ).toBeVisible();

  const warning = page.getByRole('region', { name: en('console.reports.sanction.title') });
  const warn = warning.getByRole('button', { name: en('console.sanctions.button.warn') });
  await expect(warn).toBeEnabled();
  await warn.click();
  const dialog = page.getByRole('dialog', { name: en('console.sanctions.button.warn') });
  await dialog.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
  await expectAccessible(page);
  await dialog.getByRole('button', { name: en('console.sanctions.confirm.warn') }).click();

  await expect(page.getByText(en('console.reports.sanction.done'))).toBeVisible();
  await expect(page.getByText(status('actioned'), { exact: true })).toBeVisible();
  const trail = page.getByRole('region', { name: en('console.audit.title') });
  const entries = trail.getByRole('list', { name: en('console.audit.list') }).getByRole('listitem');
  await expect(entries.first()).toContainText(en('console.audit.action.moderation.warn'));
  await expect(entries.first()).toContainText(REASON);
  await expect(entries.first()).toContainText(LINA.display_name);
  await expect(entries).toHaveCount(2); // the warning, and Take before it
  await expectAccessible(page);

  // What the console sent: the reason, this report as the one to close, and a request id the server dedupes by.
  const apply = api.calls.find((call) => call.name === 'admin_apply_sanction');
  expect(apply?.args).toMatchObject({
    p_user_id: RAMI.user_id,
    p_action: 'warn',
    p_reason: REASON,
    p_report_ids: [MAYA_REPORT],
  });
  expect(String(apply?.args['p_client_request_id'])).toMatch(/^[0-9a-f-]{36}$/);
  expect(api.report(MAYA_REPORT)?.status).toBe('actioned');

  // Back in the queue only the seed's report is open any more.
  await page.getByRole('link', { name: en('console.reports.back') }).click();
  await expect(
    page.getByRole('table', { name: en('console.reports.title') }).getByRole('row'),
  ).toHaveCount(2);
});

test('a moderator dismisses one report and escalates another; an escalated report is an admin’s', async ({
  page,
}) => {
  const api = await fakeStaffApi(page, ['moderator']);
  for (const [id, action, to] of [
    [SEED_REPORT, 'dismiss', 'dismissed'],
    [MAYA_REPORT, 'escalate', 'escalated'],
  ] as const) {
    await openSignedIn(page, `/reports/${id}`);
    await page.getByRole('button', { name: en('console.reports.action.take') }).click();
    await page.getByRole('radio', { name: en(`console.reports.decide.action.${action}`) }).check();
    await page.getByRole('button', { name: en(`console.reports.decide.action.${action}`) }).click();
    const dialog = page.getByRole('dialog', { name: en('console.reports.decide.dialogTitle') });
    await dialog.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
    await dialog
      .getByRole('button', { name: en(`console.reports.decide.action.${action}`) })
      .click();
    await expect(page.getByText(en('console.reports.decide.done'))).toBeVisible();
    await expect(page.getByText(status(to), { exact: true })).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: en('console.audit.title') })
        .getByRole('listitem')
        .first(),
    ).toContainText(en(`console.audit.action.report.${action}`));
    expect(api.report(id)?.status).toBe(to);
    // The reason typed in the dialog is the one sent and the one the trail shows (06 §9.3).
    const call = api.calls.findLast((c) => c.name === `admin_${action}_report`);
    expect(call?.args).toMatchObject({ p_report_id: id, p_reason: REASON });
    await expect(page.getByRole('region', { name: en('console.audit.title') })).toContainText(
      REASON,
    );
    expect(api.calls.find((c) => c.name === 'admin_assign_report')?.args).toMatchObject({
      p_assignee: LINA.user_id,
    });
  }
  // A closed report offers a moderator no Reopen (an admin's step).
  await openSignedIn(page, `/reports/${SEED_REPORT}`);
  await expect(page.getByText(en('console.reports.decide.none.dismissed'))).toBeVisible();
  await expect(
    page.getByRole('radio', { name: en('console.reports.decide.action.reopen') }),
  ).toHaveCount(0);
  await openSignedIn(page, `/reports/${MAYA_REPORT}`);
  // The escalated report now offers the moderator nothing, and no Warn step.
  await expect(page.getByText(en('console.reports.decide.none.escalated'))).toBeVisible();
  await expect(
    page.getByRole('region', { name: en('console.reports.sanction.title') }),
  ).toBeHidden();
  await expectAccessible(page);
});

test('an admin may ban from an escalated report and reopen a closed one', async ({ page }) => {
  const api = await fakeStaffApi(page, ['admin']);
  await openSignedIn(page, `/reports/${MAYA_REPORT}`);
  await page.getByRole('button', { name: en('console.reports.action.take') }).click();
  await page.getByRole('radio', { name: en('console.reports.decide.action.escalate') }).check();
  await page.getByRole('button', { name: en('console.reports.decide.action.escalate') }).click();
  const dialog = page.getByRole('dialog', { name: en('console.reports.decide.dialogTitle') });
  await dialog.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
  await dialog.getByRole('button', { name: en('console.reports.decide.action.escalate') }).click();
  await expect(page.getByText(status('escalated'), { exact: true })).toBeVisible();
  // An admin decides it: the ban is theirs alone (06 §9.5), shown with the other steps.
  const warning = page.getByRole('region', { name: en('console.reports.sanction.title') });
  await expect(
    warning.getByRole('button', { name: en('console.sanctions.ban.button') }),
  ).toBeVisible();
  await expectAccessible(page);

  await openSignedIn(page, `/reports/${SEED_REPORT}`);
  await page.getByRole('button', { name: en('console.reports.action.take') }).click();
  await page.getByRole('radio', { name: en('console.reports.decide.action.dismiss') }).check();
  await page.getByRole('button', { name: en('console.reports.decide.action.dismiss') }).click();
  await dialog.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
  await dialog.getByRole('button', { name: en('console.reports.decide.action.dismiss') }).click();
  await expect(page.getByText(status('dismissed'), { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: en('console.reports.decide.action.reopen') }).check();
  await page.getByRole('button', { name: en('console.reports.decide.action.reopen') }).click();
  await dialog.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
  await dialog.getByRole('button', { name: en('console.reports.decide.action.reopen') }).click();
  await expect(page.getByText(status('in_review'), { exact: true })).toBeVisible();
  expect(api.report(SEED_REPORT)?.status).toBe('in_review');
  for (const name of ['admin_escalate_report', 'admin_dismiss_report', 'admin_reopen_report']) {
    expect(api.calls.find((c) => c.name === name)?.args).toMatchObject({ p_reason: REASON });
  }
});

test('a refusal is shown as the server gave it, and the page reads the report again', async ({
  page,
}) => {
  const api = await fakeStaffApi(page, ['moderator']);
  await openSignedIn(page, `/reports/${MAYA_REPORT}`);
  const take = page.getByRole('button', { name: en('console.reports.action.take') });
  await expect(take).toBeVisible();
  // Another moderator takes it first: the server refuses ours with invalid_state.
  const other = api.report(MAYA_REPORT);
  if (other !== undefined) {
    other.status = 'in_review';
    other.assigned_to = OTHER_MODERATOR;
  }
  await take.click();
  await expect(page.getByRole('alert')).toContainText(en('errors.invalid_state'));
  await expect(page.getByText(OTHER_MODERATOR.display_name)).toBeVisible();
  await expect(take).toBeHidden();
  await expectAccessible(page);
});

test('member-written text is drawn inert and no coordinate reaches the page (06 §2, §13.4)', async ({
  page,
}) => {
  await fakeStaffApi(page, ['moderator']);
  await openSignedIn(page, `/reports/${MAYA_REPORT}`);
  const evidence = page.getByRole('region', { name: en('console.reports.detail.evidence') });
  await expect(evidence).toContainText(MARKUP);
  // The markup is text: no element came out of it, and its handler never ran.
  await expect(evidence.locator('img')).toHaveCount(0);
  expect(await page.title()).toBe(
    `${en('console.reports.title')} · ${en('console.shell.productName')}`,
  );
  const text = await page.locator('body').innerText();
  expect(text).not.toMatch(/33\.93421|35\.59187/);
  expect(await page.content()).not.toMatch(/33\.93421|35\.59187/);
});
