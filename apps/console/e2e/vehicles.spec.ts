// The car review queue in a real browser (design 06 §9.13, §13.3): a waiting car is lowered with a reason, the
// request carries the car as it was read, and the list is read again. The staff API is a stand-in. Fictitious data only.
import { en, expect, expectAccessible, test } from './fixtures';
import { bootAnswer, ok, openSignedIn, refuse, serveRpc } from './rpc-stub';

const STAFF = { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Joseph Chahine' };
const CAR = {
  vehicle_id: '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  owner: { user_id: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', display_name: 'Maya Khoury' },
  vehicle_model_id: 7,
  make: 'Category',
  model: 'Large SUV',
  variant: null,
  category: 'large_suv',
  year: 2020,
  l_per_100km: 13.1,
  kwh_per_100km: null,
  created_at: '2026-12-27T10:00:00+00:00',
};
// The category defaults the page reads from the models table.
const DEFAULTS = [
  { category: 'compact', l_per_100km: 7.7 },
  { category: 'large_suv', l_per_100km: 13.1 },
];

test('a waiting car is lowered to a smaller category, with a reason', async ({ page }) => {
  await page.route('**/rest/v1/vehicle_models**', async (route) => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers':
        route.request().headers()['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET, OPTIONS',
    };
    if (route.request().method() === 'OPTIONS') await route.fulfill({ status: 204, headers });
    else await route.fulfill({ status: 200, headers, json: DEFAULTS });
  });
  let waiting = [CAR];
  const calls = await serveRpc(page, (name) => {
    const boot = bootAnswer(name, { ...STAFF, roles: ['moderator'] });
    if (boot !== undefined) {
      // The page is behind its flag.
      return name === 'admin_whoami'
        ? ok({ ...(boot.body as object), flags: { vehicles: true } })
        : boot;
    }
    if (name === 'admin_list_vehicle_reviews') return ok(waiting);
    if (name !== 'admin_decide_vehicle_review') return refuse('not_found', 404);
    waiting = [];
    return ok({ vehicle_id: CAR.vehicle_id, review_status: 'downgraded' });
  });
  await openSignedIn(page, '/car-reviews');
  await expect(
    page.getByRole('cell', { name: en('vehicles.category.large_suv'), exact: true }),
  ).toBeVisible();
  await expectAccessible(page);

  await page
    .getByRole('button', {
      name: en('console.carReviews.decideFor').replace('{{name}}', CAR.owner.display_name),
    })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('radio', {
      name: en('console.carReviews.option.downgrade').replace(
        '{{category}}',
        en('vehicles.category.compact'),
      ),
    })
    .check();
  await dialog
    .getByRole('textbox', { name: en('console.reason.label') })
    .fill('Checked against the list');
  await expectAccessible(page);
  await dialog.getByRole('button', { name: en('console.carReviews.confirm') }).click();

  await expect(page.getByText(en('console.carReviews.empty'))).toBeVisible();
  expect(calls.find((call) => call.name === 'admin_decide_vehicle_review')?.args).toEqual({
    p_vehicle_id: CAR.vehicle_id,
    p_vehicle_model_id: CAR.vehicle_model_id,
    p_model_year: CAR.year,
    p_decision: 'downgrade',
    p_category: 'compact',
    p_reason: 'Checked against the list',
  });
});
