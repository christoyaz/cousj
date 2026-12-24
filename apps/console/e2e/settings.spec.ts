// Saving a rule in a real browser (design 06 §9.9, §11): the change goes with the version it was read at and a
// reason; when someone else saved the key first, the page says so, shows their value and saves nothing of ours.
// The staff API is a stand-in. Fictitious data only.
import { en, expect, expectAccessible, test } from './fixtures';
import { bootAnswer, ok, openSignedIn, refuse, serveRpc } from './rpc-stub';

const STAFF = { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Joseph Chahine' };
const KEY = 'cancel.passenger_late_before';

test('a rule saved over someone else’s change is refused and shows theirs', async ({ page }) => {
  const stored = { value: 2, version: 3 };
  const calls = await serveRpc(page, (name, args) => {
    const boot = bootAnswer(name, { ...STAFF, roles: ['admin'] });
    if (boot !== undefined) return boot;
    if (name === 'admin_list_settings') {
      return ok([
        {
          key: KEY,
          ...stored,
          value_schema: { type: 'integer', minimum: 0, maximum: 48 },
          editable: true,
          group: 'cancel',
          phase: 'core',
          description_key: null,
          updated_at: '2026-12-22T08:00:00+00:00',
          reason: null,
        },
      ]);
    }
    if (name !== 'admin_update_settings') return refuse('not_found', 404);
    const [change] = args['p_changes'] as { expected_version: number; value: number }[];
    if (change?.expected_version !== stored.version) {
      return {
        status: 409,
        body: {
          code: 'PT409',
          message: 'version_conflict',
          details: JSON.stringify({ key: KEY }),
          hint: 'errors.version_conflict',
        },
      };
    }
    Object.assign(stored, { value: change.value, version: stored.version + 1 });
    return ok([{ key: KEY, ...stored, updated_at: new Date().toISOString() }]);
  });
  await openSignedIn(page, '/rules');
  const field = page.getByRole('spinbutton', { name: new RegExp(KEY.replaceAll('.', '\\.')) });
  await expect(field).toHaveValue('2');

  // Someone else saves while this page is open.
  Object.assign(stored, { value: 6, version: 4 });
  const save = async (value: string) => {
    await field.fill(value);
    await page.getByRole('button', { name: en('console.settings.review') }).click();
    const dialog = page.getByRole('dialog');
    await dialog
      .getByRole('textbox', { name: en('console.reason.label') })
      .fill('Agreed with the moderators.');
    await dialog.getByRole('button', { name: en('console.settings.confirm') }).click();
  };
  await save('4');
  await expect(page.getByRole('alert')).toHaveText(
    en('console.settings.conflict').replace('{{key}}', KEY),
  );
  await expect(field).toHaveValue('6');
  expect(stored).toEqual({ value: 6, version: 4 });
  await expectAccessible(page);

  await save('4');
  // The page also holds an empty status for a failed re-read.
  await expect(
    page.getByRole('status').filter({ hasText: en('console.settings.saved') }),
  ).toBeVisible();
  expect(calls.filter((call) => call.name === 'admin_update_settings')).toHaveLength(2);
  expect(stored).toEqual({ value: 4, version: 5 });
});
