// The report and campus dialogs refused for an old sign-in or an owed code (design 06 §8.2; 08 §5.9) act as the
// staff dialogs do: the code box or the new sign-in, the dialog and its text kept, and no read that would send the
// page to /mfa under the dialog. Server faked at the client; fictitious data only.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthContext } from './auth/AuthProvider';
import { fakeAuth } from './auth/test-auth';
import { consoleI18n } from './i18n';
import { CampusDetailPage } from './pages/campuses/CampusDetailPage';
import { GatesPanel } from './pages/campuses/GatesPanel';
import { ReportDetailPage } from './pages/reports/ReportDetailPage';
import { asStaff, fakeClient, ok, refused, renderPage } from './pages/reports/testing';

const t = (key: string, values?: Record<string, unknown>) => consoleI18n.t(key, values);
const AT = '2026-12-17T08:00:00+00:00';
const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const REASON = 'Checked the facts today.';
const report = {
  id: ID,
  target_kind: 'member',
  category: 'harassment',
  source: 'chat',
  status: 'in_review',
  escalated: false,
  created_at: AT,
  target: { user_id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f', display_name: 'Maya Khoury' },
  reporter: { user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', display_name: 'Omar Haddad' },
  assigned_to: null,
  note: 'Please look.',
  resolution_reason: null,
  updated_at: AT,
  closed_at: null,
  has_conversation: true,
  evidence: null,
  target_history: {
    account_status: 'active',
    reports_received_12m: 0,
    blocking_cancellations: 0,
    sanctions: [],
  },
  related: [],
};
const conversation = {
  messages: [
    {
      id: 2,
      sender: 'target',
      kind: 'text',
      body: 'A rude fictitious line.',
      quick_reply_code: null,
      sent_at: AT,
      removed: false,
    },
  ],
  truncated: false,
};
const campus = {
  id: ID,
  code: 'CST',
  name: 'Science and Technology Campus',
  short_name: 'CST',
  aliases: [],
  address: 'Mar Roukoz',
  location: { type: 'Point', coordinates: [35.56, 33.86] },
  geofence: {
    type: 'Polygon',
    coordinates: [
      [
        [35.55, 33.85],
        [35.57, 33.85],
        [35.57, 33.87],
        [35.55, 33.85],
      ],
    ],
  },
  geofence_kind: 'outline',
  active: true,
  sort: 1,
  updated_at: AT,
  trips_next_7d: 0,
  active_series: 0,
  open_pins: 0,
  active_gates: 0,
};
const gate = {
  id: '00000000-0000-4000-8000-0000000000d1',
  name: 'Main gate',
  kind: 'campus_gate',
  locality: 'Mkalles',
  district: 'Metn',
  location: { type: 'Point', coordinates: [35.56, 33.86] },
  campus_id: ID,
  campus_code: 'CST',
  active: true,
  updated_at: AT,
};
const READS: Record<string, unknown> = {
  admin_get_report: report,
  admin_entity_audit: [],
  admin_list_campuses: [campus],
  admin_list_places: [gate],
};

function setup(element: ReactElement, path: string, at: string, write: (name: string) => unknown) {
  const { client, calls } = fakeClient(
    asStaff(['admin'], ({ name }) =>
      name in READS ? ok(READS[name]) : (write(name) as ReturnType<typeof ok>),
    ),
  );
  renderPage(
    client,
    [{ path, element: <AuthContext.Provider value={fakeAuth()}>{element}</AuthContext.Provider> }],
    at,
  );
  return (name: string) => calls.filter((call) => call.name === name).length;
}
const press = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
async function confirm(button: string) {
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.change(dialog.getByRole('textbox', { name: t('console.reason.label') }), {
    target: { value: REASON },
  });
  fireEvent.click(dialog.getByRole('button', { name: button }));
  await dialog.findByRole('alert');
  const reason = dialog.getByRole<HTMLTextAreaElement>('textbox', {
    name: t('console.reason.label'),
  });
  expect(reason.value).toBe(REASON);
  return dialog;
}
const owed = () => refused('mfa_required', 401);
const codeBox = { name: t('console.stepup.code') };

const onReport = (write: (name: string) => unknown) =>
  setup(<ReportDetailPage />, '/reports/:id', `/reports/${ID}`, write);

afterEach(cleanup);

describe('a report or campus dialog refused because the code is owed', () => {
  it('report decision: asks the code in the dialog', async () => {
    onReport(owed);
    fireEvent.click(
      await screen.findByRole('radio', { name: t('console.reports.decide.action.dismiss') }),
    );
    await press(t('console.reports.decide.action.dismiss'));
    const dialog = await confirm(t('console.reports.decide.action.dismiss'));
    expect(dialog.getByRole('textbox', codeBox)).toBeTruthy();
  });

  it('full conversation: asks the code in the dialog', async () => {
    onReport(owed);
    await press(t('console.reports.conversation.view'));
    const dialog = await confirm(t('console.reports.conversation.view'));
    expect(dialog.getByRole('textbox', codeBox)).toBeTruthy();
  });

  it('message removal: asks the code in the dialog', async () => {
    onReport((name) => (name === 'admin_get_report_conversation' ? ok(conversation) : owed()));
    await press(t('console.reports.conversation.view'));
    const view = within(await screen.findByRole('dialog'));
    fireEvent.change(view.getByRole('textbox', { name: t('console.reason.label') }), {
      target: { value: REASON },
    });
    fireEvent.click(view.getByRole('button', { name: t('console.reports.conversation.view') }));
    await press(t('console.reports.conversation.remove'));
    const dialog = await confirm(t('console.reports.conversation.remove'));
    expect(dialog.getByRole('textbox', codeBox)).toBeTruthy();
  });

  it('closing a campus: asks the code in the dialog', async () => {
    setup(<CampusDetailPage />, '/campuses/:id', `/campuses/${ID}`, owed);
    await press(t('console.campuses.closeAction'));
    const dialog = await confirm(t('console.campuses.closeAction'));
    expect(dialog.getByRole('textbox', codeBox)).toBeTruthy();
  });

  it('closing a gate: asks the code in the dialog and reads nothing again', async () => {
    const sent = setup(<GatesPanel campusId={ID} />, '/', '/', owed);
    await press(t('console.campuses.gates.close', { name: gate.name }));
    const dialog = await confirm(t('console.campuses.gates.closeAction'));
    expect(dialog.getByRole('textbox', codeBox)).toBeTruthy();
    // A read refused the same way would send the page to /mfa (RequireStaff) and lose the dialog.
    await waitFor(() => expect(sent('admin_set_place_active')).toBe(1));
    expect(sent('admin_list_places')).toBe(1);
  });

  it('closing a gate with an old sign-in: offers to sign in again', async () => {
    setup(<GatesPanel campusId={ID} />, '/', '/', () => refused('reauth_required', 401));
    await press(t('console.campuses.gates.close', { name: gate.name }));
    const dialog = await confirm(t('console.campuses.gates.closeAction'));
    expect(dialog.getByRole('button', { name: t('console.stepup.signIn') })).toBeTruthy();
    expect(dialog.getByText(t('console.stepup.copy'))).toBeTruthy();
  });
});

// A lost answer leaves a save unsettled: the next try reads before it sends, and that read is what is refused.
describe('a sign-in refusal after a lost answer', () => {
  const lost = () => ({ data: null, error: { message: 'Failed to fetch' }, status: 0 });
  const type = async (name: string, value: string) =>
    fireEvent.change(await screen.findByRole('textbox', { name }), { target: { value } });

  it('new gate: says the refusal and asks the code', async () => {
    let owes = false;
    const { client } = fakeClient(
      asStaff(['admin'], ({ name }) => {
        if (owes) return owed();
        return name === 'admin_list_places' ? ok([gate]) : lost();
      }),
    );
    renderPage(
      client,
      [
        {
          path: '/',
          element: (
            <AuthContext.Provider value={fakeAuth()}>
              <GatesPanel campusId={ID} />
            </AuthContext.Provider>
          ),
        },
      ],
      '/',
    );
    await press(t('console.campuses.gates.add'));
    await type(t('console.campuses.gates.field.name'), 'Car park P2');
    await type(t('console.campuses.gates.field.locality'), 'Mkalles');
    fireEvent.change(
      screen.getByRole('combobox', { name: t('console.campuses.gates.field.district') }),
      { target: { value: 'Metn' } },
    );
    await type(t('console.campuses.gates.field.latitude'), '33.861');
    await type(t('console.campuses.gates.field.longitude'), '35.561');
    await press(t('console.campuses.gates.save'));
    const dialog = await confirm(t('console.campuses.gates.save'));
    owes = true;
    fireEvent.click(dialog.getByRole('button', { name: t('console.campuses.gates.save') }));
    expect(await dialog.findByRole('textbox', codeBox)).toBeTruthy();
  });
});
