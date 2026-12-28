// The pricing page in a real browser (design 06 §9.12, §13.3): a fuel table held for review is approved with a
// reason, and a changed cost-share rule is published from the version in force. The staff API is a stand-in.
// Fictitious data only.
import { en, expect, expectAccessible, test } from './fixtures';
import { bootAnswer, ok, openSignedIn, refuse, serveRpc } from './rpc-stub';

const ADMIN = {
  user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b',
  display_name: 'Joseph Chahine',
  roles: ['admin'],
};

const fuelRow = (id: number, status: 'approved' | 'pending', effectiveOn: string) => ({
  id,
  grade: 'ron95',
  price_lbp_per_20l: status === 'pending' ? 2_500_000 : 2_000_000,
  effective_on: effectiveOn,
  decision_no: null,
  source: 'ipt',
  source_url: 'https://prices.example.test/fuel',
  notes: status === 'pending' ? ['jump_over_bound'] : [],
  status,
  decided_by_name: null,
  decided_at: null,
  reason: null,
  fetched_at: '2027-03-09T08:00:00Z',
  change_pct: status === 'pending' ? 25 : null,
});

const RULES = {
  version: 1,
  effective_from: '2027-03-02T09:00:00+00:00',
  driver_weight: 0.5,
  min_seat_minor: 100,
  rounding_step_minor: 5,
  peak_factor: 1.14,
  peak_windows: [{ days: [1, 2], start: '07:00', end: '09:00' }],
  rw_factor_epa: 1,
  rw_factor_wltp: 1.2,
  rw_factor_nedc: 1.4,
  full_cost_usd_per_km: 0.4,
  full_cost_source: 'An invented cost table',
  frozen_fuel_price_id: null,
  created_by_name: 'Staff Tester',
  reason: 'The rules were agreed',
  created_at: '2027-03-02T09:00:00+00:00',
};

test('a held fuel table is approved, then the rules are published', async ({ page }) => {
  let held = [fuelRow(2, 'pending', '2027-03-09')];
  const calls = await serveRpc(page, (name) => {
    const boot = bootAnswer(name, ADMIN);
    if (boot !== undefined) return boot;
    if (name === 'admin_list_fuel_prices') {
      return ok({
        held,
        rows: [fuelRow(1, 'approved', '2027-03-02')],
        next_before: null,
        health: {
          last_good_at: '2027-03-09T08:00:00Z',
          last_failure_at: null,
          last_failure: null,
          stale: false,
        },
      });
    }
    if (name === 'admin_approve_fuel_price') {
      held = [];
      return ok({ ids: [2], status: 'approved' });
    }
    if (name === 'admin_get_pricing_settings') return ok({ current: RULES, history: [RULES] });
    if (name === 'admin_publish_pricing_settings') return ok({ version: 2 });
    return refuse('not_found', 404);
  });
  await openSignedIn(page, '/pricing');

  const approve = page.getByRole('button', { name: /^Approve the table of / });
  await approve.click();
  let dialog = page.getByRole('dialog');
  await dialog
    .getByRole('textbox', { name: en('console.reason.label') })
    .fill('Matches the published page');
  await dialog.getByRole('button', { name: en('console.fuel.approve.confirm') }).click();
  // Closed only once the server answered; until then the page behind is hidden from role queries.
  await expect(dialog).toBeHidden();
  await expect(approve).toHaveCount(0);
  expect(calls.find((call) => call.name === 'admin_approve_fuel_price')?.args).toEqual({
    p_fuel_price_id: 2,
    p_reason: 'Matches the published page',
  });

  await page.getByRole('tab', { name: en('console.pricing.tab.rules') }).click();
  await page.getByRole('checkbox', { name: 'Sunday' }).check();
  await expectAccessible(page);
  await page.getByRole('button', { name: en('console.pricing.rules.publish') }).click();
  dialog = page.getByRole('dialog');
  await dialog
    .getByRole('textbox', { name: en('console.reason.label') })
    .fill('Sunday rush agreed');
  await dialog.getByRole('button', { name: en('console.pricing.rules.confirm') }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: en('console.pricing.rules.published').replace('{{version}}', '2') }),
  ).toBeVisible();
  expect(calls.find((call) => call.name === 'admin_publish_pricing_settings')?.args).toMatchObject({
    p_expected_version: 1,
    p_reason: 'Sunday rush agreed',
    p_body: { peak_windows: [{ days: [1, 2, 7], start: '07:00', end: '09:00' }] },
  });
});
