// C09 Rules and C10 App settings (design 06 §9.9, §9.10, §11): the registry's keys by group, edited in one versioned
// form: the changed keys, a diff of old and new inside the reason dialog, one save with the version each key was
// read at. A moderator reads the rules page only and edits nothing. Queried by role and name (09 §4.10); the server's
// answers are faked at the client (the typed calls are tested in @cousj/api-client).
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  asStaff,
  fakeClient,
  ok,
  refused,
  renderPage,
  type Answer,
  type Call,
} from '../reports/testing';
import { RulesPage } from './RulesPage';
import { SettingsPage } from './SettingsPage';

const AT = '2026-12-18T08:00:00+00:00';
const row = (key: string, value: unknown, value_schema: unknown, group: string, extra = {}) => ({
  key,
  value,
  value_schema,
  editable: true,
  group,
  phase: 'Core',
  description_key: `settings.${key}.help`,
  version: 3,
  updated_at: AT,
  reason: null,
  ...extra,
});
const registry = [
  row(
    'cancel.passenger_late_before',
    2,
    { type: 'integer', unit: 'hours', minimum: 0, maximum: 8760 },
    'cancel',
  ),
  row(
    'cancel.driver_reason_max_chars',
    140,
    { type: 'integer', minimum: 1, maximum: 1000000 },
    'cancel',
    {
      editable: false,
    },
  ),
  row('moderation.ban_requires_admin', true, { type: 'boolean' }, 'moderation'),
  row(
    'auth.provider',
    'keycloak',
    { type: 'string', enum: ['keycloak', 'azure'] },
    'public_config',
  ),
  row('app.maintenance', false, { type: 'boolean' }, 'public_config'),
];

function setup(roles: string[], answer: (call: Call) => Answer = () => ok([])) {
  const { client, calls } = fakeClient(
    asStaff(roles, (call) => (call.name === 'admin_list_settings' ? ok(registry) : answer(call))),
  );
  return { calls, client };
}
const updates = (calls: Call[]) => calls.filter((c) => c.name === 'admin_update_settings');

afterEach(cleanup);

const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

describe('RulesPage (C09)', () => {
  it('lists only the rules groups, one labelled field per key with its unit', async () => {
    const { client } = setup(['admin']);
    renderPage(client, [{ path: '/rules', element: <RulesPage /> }], '/rules');
    const hours = await screen.findByRole('spinbutton', { name: /cancel\.passenger_late_before/ });
    expect((hours as HTMLInputElement).value).toBe('2');
    expect(screen.getByRole('checkbox', { name: /moderation\.ban_requires_admin/ })).toBeTruthy();
    expect(screen.getByText(/hours/)).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: /auth\.provider/ })).toBeNull();
  });

  it('saves the changed keys only, each with its read version, after the diff and a reason', async () => {
    const { client, calls } = setup(['admin'], (call) =>
      call.name === 'admin_update_settings'
        ? ok([{ key: 'cancel.passenger_late_before', value: 3, version: 4, updated_at: AT }])
        : ok([]),
    );
    renderPage(client, [{ path: '/rules', element: <RulesPage /> }], '/rules');
    const field = await screen.findByRole('spinbutton', { name: /cancel\.passenger_late_before/ });
    const review = screen.getByRole('button', { name: 'Review changes' });
    expect((review as HTMLButtonElement).disabled).toBe(true);
    type(field, '3');
    fireEvent.click(review);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/cancel\.passenger_late_before/)).toBeTruthy();
    expect(within(dialog).getByText('2 → 3')).toBeTruthy();
    type(within(dialog).getByRole('textbox'), 'Longer notice for the demo');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(updates(calls)).toHaveLength(1));
    expect(updates(calls)[0]?.args).toEqual({
      p_changes: [{ key: 'cancel.passenger_late_before', value: 3, expected_version: 3 }],
      p_reason: 'Longer notice for the demo',
    });
    expect(await screen.findByText('Settings saved.')).toBeTruthy();
  });

  it('says another admin saved first, with the key, and reads the registry again', async () => {
    const { client, calls } = fakeClient(
      asStaff(['admin'], (call) =>
        call.name === 'admin_list_settings'
          ? ok(registry)
          : {
              data: null,
              error: {
                code: 'PT409',
                message: 'version_conflict',
                details: '{"key": "cancel.passenger_late_before", "version": 4}',
                hint: 'errors.version_conflict',
              },
              status: 409,
            },
      ),
    );
    renderPage(client, [{ path: '/rules', element: <RulesPage /> }], '/rules');
    const field = await screen.findByRole('spinbutton', { name: /cancel\.passenger_late_before/ });
    type(field, '5');
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    const dialog = await screen.findByRole('dialog');
    type(within(dialog).getByRole('textbox'), 'Longer notice for the demo');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save settings' }));
    expect(
      await screen.findByText(/cancel\.passenger_late_before was changed by someone else/),
    ).toBeTruthy();
    await waitFor(() =>
      expect(calls.filter((c) => c.name === 'admin_list_settings').length).toBeGreaterThan(1),
    );
  });

  it('gives a moderator the values to read and nothing to edit or save', async () => {
    const { client, calls } = setup(['moderator']);
    renderPage(client, [{ path: '/rules', element: <RulesPage /> }], '/rules');
    expect(await screen.findByText('cancel.passenger_late_before')).toBeTruthy();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Review changes' })).toBeNull();
    expect(updates(calls)).toHaveLength(0);
  });

  it('shows the console sentence when the registry cannot be read', async () => {
    const { client } = fakeClient(() => refused('forbidden', 403));
    renderPage(client, [{ path: '/rules', element: <RulesPage /> }], '/rules');
    expect(await screen.findByText(/don't have permission/i)).toBeTruthy();
  });
});

describe('SettingsPage (C10)', () => {
  it('lists the groups outside the rules: a choice, a switch', async () => {
    const { client } = setup(['admin']);
    renderPage(client, [{ path: '/settings', element: <SettingsPage /> }], '/settings');
    const provider = await screen.findByRole('combobox', { name: /auth\.provider/ });
    expect((provider as HTMLSelectElement).value).toBe('keycloak');
    expect(screen.getByRole('checkbox', { name: /app\.maintenance/ })).toBeTruthy();
    expect(screen.queryByRole('spinbutton', { name: /cancel\.passenger_late_before/ })).toBeNull();
  });

  it('saves a switch and a choice together as one save', async () => {
    const { client, calls } = setup(['admin'], (call) =>
      call.name === 'admin_update_settings' ? ok([]) : ok([]),
    );
    renderPage(client, [{ path: '/settings', element: <SettingsPage /> }], '/settings');
    fireEvent.click(await screen.findByRole('checkbox', { name: /app\.maintenance/ }));
    type(screen.getByRole('combobox', { name: /auth\.provider/ }), 'azure');
    fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('false → true')).toBeTruthy();
    type(within(dialog).getByRole('textbox'), 'Open the real sign-in page');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(updates(calls)).toHaveLength(1));
    expect(updates(calls)[0]?.args).toEqual({
      p_changes: [
        { key: 'auth.provider', value: 'azure', expected_version: 3 },
        { key: 'app.maintenance', value: true, expected_version: 3 },
      ],
      p_reason: 'Open the real sign-in page',
    });
  });

  it('tells a moderator these settings are for admins and reads nothing', async () => {
    const { client, calls } = setup(['moderator']);
    renderPage(client, [{ path: '/settings', element: <SettingsPage /> }], '/settings');
    expect(await screen.findByText('These settings are for admins.')).toBeTruthy();
    expect(calls.map((c) => c.name)).not.toContain('admin_list_settings');
  });
});

describe('the help sentences', () => {
  it('shows what a setting does in English under it', async () => {
    const { client } = fakeClient(asStaff(['admin'], () => ok(registry)));
    renderPage(client, [{ path: '/', element: <RulesPage /> }], '/');
    expect(
      await screen.findByText(
        /A passenger who cancels closer to departure than this cancels late\./,
      ),
    ).toBeTruthy();
  });
});

describe('a description key the console does not know', () => {
  it('shows the setting without a sentence, even when the key names an object member', async () => {
    const odd = registry.map((r) => ({ ...r, description_key: 'constructor' }));
    const { client } = fakeClient(asStaff(['admin'], () => ok(odd)));
    renderPage(client, [{ path: '/', element: <RulesPage /> }], '/');
    expect(
      await screen.findByRole('spinbutton', { name: /cancel\.passenger_late_before/ }),
    ).toBeTruthy();
  });
});
