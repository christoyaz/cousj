// The Gates tab in a real browser (design 06 §9.7): an admin adds a gate, edits it and closes it, each with a
// reason; a gate is never deleted. The staff API is a stand-in that keeps what it is sent. Fictitious data only.
import type { Page } from '@playwright/test';
import { en, expect, expectAccessible, test } from './fixtures';
import { bootAnswer, ok, openSignedIn, refuse, serveRpc } from './rpc-stub';

const STAFF = { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Joseph Chahine' };
const CAMPUS = '00000000-0000-4000-8000-0000000000c1';
const AT = '2026-12-22T08:00:00+00:00';
const t = (key: string) => en(`console.campuses.${key}`);
const gate = (key: string) => t(`gates.${key}`);

const campus = {
  id: CAMPUS,
  code: 'CST',
  name: 'Science and Technology Campus',
  short_name: 'CST Mar Roukoz',
  aliases: [],
  address: 'A fictitious street',
  location: { type: 'Point', coordinates: [35.56, 33.86] },
  geofence: null,
  geofence_kind: 'fallback',
  active: true,
  sort: 1,
  updated_at: AT,
  trips_next_7d: 0,
  active_series: 0,
  open_pins: 0,
  active_gates: 0,
};

async function fakeGatesApi(page: Page) {
  let gates: Record<string, unknown>[] = [];
  return serveRpc(page, (name, args) => {
    const boot = bootAnswer(name, { ...STAFF, roles: ['admin'] });
    if (boot !== undefined) return boot;
    if (name === 'admin_list_campuses') return ok([campus]);
    if (name === 'admin_list_places') return ok(gates);
    if (name === 'admin_upsert_place') {
      const sent = args['p_place'] as Record<string, unknown>;
      const old = gates.find((row) => row['id'] === sent['id']);
      const row = {
        id: '00000000-0000-4000-8000-0000000000d1',
        kind: 'campus_gate',
        campus_id: CAMPUS,
        campus_code: 'CST',
        active: true,
        ...old,
        ...sent,
        updated_at: new Date().toISOString(),
      };
      gates = [row];
      return ok(row);
    }
    if (name === 'admin_set_place_active') {
      gates = gates.map((row) => ({ ...row, active: args['p_active'] }));
      return ok(gates[0]);
    }
    return refuse('not_found', 404);
  });
}

test('an admin adds a gate, renames it and closes it', async ({ page }) => {
  const calls = await fakeGatesApi(page);
  await openSignedIn(page, `/campuses/${CAMPUS}`);
  await page.getByRole('tab', { name: gate('tab') }).click();
  await expect(page.getByText(gate('empty'))).toBeVisible();
  const reason = async (button: string, text: string) => {
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: en('console.reason.label') }).fill(text);
    await dialog.getByRole('button', { name: button }).click();
    await expect(dialog).toHaveCount(0);
  };
  const sent = (name: string) =>
    calls.filter((call) => call.name === name).map((call) => call.args);

  await page.getByRole('button', { name: gate('add') }).click();
  await page.getByRole('textbox', { name: gate('field.name') }).fill('Car park P2');
  await page.getByRole('textbox', { name: gate('field.locality') }).fill('Mkalles');
  await page.getByRole('combobox', { name: gate('field.district') }).selectOption('Metn');
  await page.getByRole('textbox', { name: gate('field.latitude') }).fill('33.861');
  await page.getByRole('textbox', { name: gate('field.longitude') }).fill('35.561');
  await page.getByRole('button', { name: gate('save') }).click();
  await reason(gate('save'), 'A new car park entrance.');
  const table = page.getByRole('table', { name: gate('caption') });
  await expect(table.getByRole('row', { name: /Car park P2/ })).toBeVisible();
  expect(sent('admin_upsert_place')[0]).toMatchObject({ p_reason: 'A new car park entrance.' });
  await expectAccessible(page);

  await page.getByRole('button', { name: gate('edit').replace('{{name}}', 'Car park P2') }).click();
  await page.getByRole('textbox', { name: gate('field.name') }).fill('Car park P3');
  await page.getByRole('button', { name: gate('save') }).click();
  await reason(gate('save'), 'The sign says P3.');
  await expect(table.getByRole('row', { name: /Car park P3/ })).toBeVisible();
  // The edit names the gate and the version it was read at, so a change made meanwhile is not overwritten.
  expect(sent('admin_upsert_place')[1]).toMatchObject({
    p_place: { id: '00000000-0000-4000-8000-0000000000d1', name: 'Car park P3' },
    p_expected_updated_at: expect.any(String),
    p_reason: 'The sign says P3.',
  });

  await page
    .getByRole('button', { name: gate('close').replace('{{name}}', 'Car park P3') })
    .click();
  await reason(gate('closeAction'), 'Closed for works.');
  await expect(
    page.getByRole('button', { name: gate('open').replace('{{name}}', 'Car park P3') }),
  ).toBeVisible();
  expect(sent('admin_set_place_active')).toEqual([
    expect.objectContaining({ p_active: false, p_reason: 'Closed for works.' }),
  ]);
});
