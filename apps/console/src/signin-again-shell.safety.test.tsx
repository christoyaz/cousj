// A dialog that asks for the code stays in the real console: inside the route guard, the shell (which reads the
// counts again after every write) and the console's query client, with every read refused as the write was (design
// 06 §4.2; 08 §5). Server faked at the client; fictitious data only.
import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { PublicConfig } from '@cousj/api-client';
import { ConsoleClientProvider } from './api/client-context';
import { createQueryClient } from './api/query-client';
import { AuthContext } from './auth/AuthProvider';
import { fakeAuth } from './auth/test-auth';
import { PublicConfigGate } from './boot/PublicConfigGate';
import { consoleI18n } from './i18n';
import { asStaff, fakeClient, ok, refused } from './pages/reports/testing';
import { createRoutes } from './router';

const t = (key: string, values?: Record<string, unknown>) => consoleI18n.t(key, values);
const ID = '00000000-0000-4000-8000-0000000000a1';
const REASON = 'Left the moderation team.';
const CONFIG: PublicConfig = {
  provider: 'keycloak',
  minVersion: { android: '1.0.0', ios: '1.0.0' },
  maintenance: false,
  supportEmail: null,
};
const staff = [
  {
    user_id: ID,
    display_name: 'Rita Nader',
    account_status: 'active',
    last_sign_in_at: '2026-12-17T08:00:00+00:00',
    mfa_enrolled: true,
    roles: [{ role: 'moderator', granted_at: '2026-12-17T08:00:00+00:00', granted_by: null }],
  },
];
const wait = (ms: number) => act(() => new Promise((done) => setTimeout(done, ms)));

function show(client: ReturnType<typeof fakeClient>['client'], at: string) {
  const auth = fakeAuth({ startedAt: new Date().toISOString() });
  const router = createMemoryRouter(createRoutes('local'), { initialEntries: [at] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <I18nextProvider i18n={consoleI18n}>
        <ConsoleClientProvider client={client}>
          <AuthContext.Provider value={auth}>
            <PublicConfigGate load={() => Promise.resolve(CONFIG)}>
              <RouterProvider router={router} />
            </PublicConfigGate>
          </AuthContext.Provider>
        </ConsoleClientProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return router;
}

afterEach(cleanup);

describe('a code owed, in the whole console', () => {
  it('keeps the dialog and the reason through the re-reads the refusal and a tab change set off', async () => {
    let owes = false;
    const { client } = fakeClient(
      asStaff(['admin'], ({ name }) => {
        if (name === 'admin_revoke_role') owes = true;
        if (owes) return refused('mfa_required', 403);
        return name === 'admin_list_staff' ? ok(staff) : ok(null);
      }),
    );
    const router = show(client, '/staff');
    const values = { role: t('console.staff.role.moderator'), name: 'Rita Nader' };
    fireEvent.click(
      await screen.findByRole(
        'button',
        { name: t('console.staff.revoke.title', values) },
        { timeout: 10_000 },
      ),
    );
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByRole('textbox', { name: t('console.reason.label') }), {
      target: { value: REASON },
    });
    fireEvent.click(dialog.getByRole('button', { name: t('console.staff.revoke.confirm') }));
    await dialog.findByRole('textbox', { name: t('console.stepup.code') });
    // Past the one retry of a refused read, then the tab is left for the authenticator and come back to.
    await wait(2500);
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await wait(2500);
    expect(router.state.location.pathname).toBe('/staff');
    expect(
      screen.getByRole<HTMLTextAreaElement>('textbox', { name: t('console.reason.label') }).value,
    ).toBe(REASON);
  }, 30_000);

  it('keeps a legal text being published, on the settings page', async () => {
    let owes = false;
    const { client } = fakeClient(
      asStaff(['admin'], ({ name }) => {
        if (name === 'admin_publish_legal_document') owes = true;
        if (owes) return refused('mfa_required', 403);
        return ok(name.startsWith('admin_list_') ? [] : null);
      }),
    );
    const router = show(client, '/settings');
    fireEvent.change(
      await screen.findByRole(
        'combobox',
        { name: t('console.reference.column.text') },
        { timeout: 10_000 },
      ),
      { target: { value: 'licences' } },
    );
    const type = (name: string, value: string) =>
      fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
    type(t('console.reference.column.version'), 'licences@v2');
    type(t('console.reference.column.title'), 'Licences');
    type(t('console.reference.body'), 'A fictitious text.');
    fireEvent.click(screen.getByRole('button', { name: t('console.reference.publishOpen') }));
    const dialog = within(await screen.findByRole('dialog'));
    fireEvent.change(dialog.getByRole('textbox', { name: t('console.reason.label') }), {
      target: { value: REASON },
    });
    fireEvent.click(dialog.getByRole('button', { name: t('console.reference.publish') }));
    await dialog.findByRole('textbox', { name: t('console.stepup.code') });
    await wait(2500);
    expect(router.state.location.pathname).toBe('/settings');
    expect(
      dialog.getByRole<HTMLTextAreaElement>('textbox', { name: t('console.reason.label') }).value,
    ).toBe(REASON);
  }, 30_000);
});
