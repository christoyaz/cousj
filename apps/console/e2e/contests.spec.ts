// The Contests pages in a real browser (design 06 §9.4, §13.3): a moderator reads the queue, opens a contest and
// decides it with a reason; a late-arrival contest has no booking to end; no coordinate is drawn (R-8). The staff
// API is a stand-in (fake-contests-api.ts).
import { en, expect, expectAccessible, test } from './fixtures';
import { openSignedIn } from './rpc-stub';
import { fakeContestsApi, LATE, LINA, MAYA, NO_SHOW, NOTE, OMAR } from './fake-contests-api';

const t = (key: string) => en(`console.contests.${key}`);
const REASON = 'The pickup evidence shows the rider was there.';
type P = import('@playwright/test').Page;
// The page's sections carry a heading but no accessible name, so the panel is found by that heading.
const decisionPanel = (page: P) =>
  page.locator('section', {
    has: page.getByRole('heading', { name: t('section.decision'), exact: true }),
  });
const decideButton = (decision: string) =>
  t('decide.button.chosen').replace('{{decision}}', t(`decision.${decision}`));

test('a moderator opens a contest from the queue and voids the mark with a reason', async ({
  page,
}) => {
  const api = await fakeContestsApi(page);
  await openSignedIn(page, '/contests');
  const table = page.getByRole('table', { name: t('caption') });
  await expect(table.getByRole('row')).toHaveCount(3); // the header and two open contests
  await expect(table.getByRole('row').nth(1)).toContainText(OMAR.display_name);
  await expect(table.getByRole('row').nth(2)).toContainText(t('noOtherParty'));
  await expectAccessible(page);

  await table.getByRole('link', { name: t('subject.passenger_no_show') }).click();
  await expect(page).toHaveURL(`/contests/${NO_SHOW}`);
  await expect(page.getByText(NOTE)).toBeVisible();
  const timeline = page.getByRole('list', { name: t('timeline') });
  await expect(timeline).toContainText(t('evidence.noCoordinates'));
  await expect(page.locator('body')).not.toContainText(/33\.93|35\.59/);
  const decide = page.getByRole('button', { name: t('decide.button.idle'), exact: true });
  await expect(decide).toBeDisabled();
  await expectAccessible(page);

  await page.getByRole('radio', { name: t('decision.void') }).check();
  await page.getByRole('radio', { name: t('bookingEnd.completed') }).check();
  await page.getByRole('button', { name: decideButton('void') }).click();
  const dialog = page.getByRole('dialog', { name: t('decide.dialogTitle') });
  await dialog.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
  await expectAccessible(page);
  await dialog.getByRole('button', { name: decideButton('void') }).click();

  const decided = decisionPanel(page);
  await expect(decided).toContainText(t('decision.void'));
  await expect(decided).toContainText(LINA.display_name);
  await expect(decided).toContainText(REASON);
  await expectAccessible(page);
  expect(api.calls.find((c) => c.name === 'admin_resolve_dispute')?.args).toMatchObject({
    p_dispute_id: NO_SHOW,
    p_decision: 'void',
    p_booking_status: 'completed',
    p_marks: [{ event_id: 7, decision: 'void' }],
    p_reason: REASON,
  });

  // Back in the queue it is no longer open.
  await page.getByRole('link', { name: t('back') }).click();
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).not.toContainText(t('subject.passenger_no_show'));
});

test('a late-arrival contest is decided without a booking state', async ({ page }) => {
  const api = await fakeContestsApi(page);
  await openSignedIn(page, `/contests/${LATE}`);
  await expect(page.getByText(MAYA.display_name).first()).toBeVisible();
  await page.getByRole('radio', { name: t('decision.uphold') }).check();
  await expect(page.getByRole('radio', { name: t('bookingEnd.completed') })).toHaveCount(0);
  await page.getByRole('button', { name: decideButton('uphold') }).click();
  const dialog = page.getByRole('dialog', { name: t('decide.dialogTitle') });
  await dialog.getByRole('textbox', { name: en('console.reason.label') }).fill(REASON);
  await dialog.getByRole('button', { name: decideButton('uphold') }).click();
  await expect(decisionPanel(page)).toContainText(t('decision.uphold'));
  const call = api.calls.find((c) => c.name === 'admin_resolve_dispute');
  expect(call?.args['p_booking_status'] ?? null).toBeNull();
  expect(call?.args['p_marks']).toEqual([{ event_id: 7, decision: 'confirm' }]);
  expect(api.contest(LATE)?.decision).toBe('uphold');
  await expectAccessible(page);
});
