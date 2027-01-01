// C06 Staff and roles, read side (design 06 §9.6): one row per staff member with the name, account state, roles with
// who granted them and when, the last console sign-in and whether MFA is enrolled. Queried by role and name
// (09 §4.10). The server's answer is faked at the client; the typed call is tested in @cousj/api-client.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { consoleI18n } from '../../i18n';
import { fakeClient, ok, refused, renderPage, type Answer, type Call } from '../reports/testing';
import { StaffPage } from './StaffPage';

const ADMIN = '00000000-0000-4000-8000-0000000000a1';
const MOD = '00000000-0000-4000-8000-0000000000b2';
const AT = '2026-12-17T08:00:00+00:00';

const staff = [
  {
    user_id: ADMIN,
    display_name: 'Rita Nader',
    account_status: 'active',
    roles: [{ role: 'admin', granted_at: AT, granted_by: null }],
    last_sign_in_at: AT,
    mfa_enrolled: true,
  },
  {
    user_id: MOD,
    display_name: 'Omar Haddad',
    account_status: 'suspended',
    roles: [
      {
        role: 'moderator',
        granted_at: AT,
        granted_by: { user_id: ADMIN, display_name: 'Rita Nader' },
      },
      { role: 'admin', granted_at: AT, granted_by: { user_id: ADMIN, display_name: 'Rita Nader' } },
    ],
    last_sign_in_at: null,
    mfa_enrolled: false,
  },
];

function setup(answer: (call: Call) => Answer = () => ok(staff)) {
  const { client, calls } = fakeClient(answer);
  renderPage(client, [{ path: '/staff', element: <StaffPage /> }], '/staff');
  return { calls };
}

afterEach(cleanup);

/** One member's row, found by its name cell (a row's name starts with its row header). */
const rowOf = (table: HTMLElement, name: string) =>
  within(table).getByRole('row', { name: new RegExp(`^${name}`) });

describe('StaffPage', () => {
  it('reads admin_list_staff once and lists every staff member as a row', async () => {
    const { calls } = setup();
    const table = await screen.findByRole('table', { name: 'Staff members and their roles' });
    expect(calls.map((call) => call.name)).toEqual(['admin_list_staff']);
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3); // the header and two members
    expect(within(rowOf(table, 'Rita Nader')).getByText('Rita Nader')).toBeTruthy();
    expect(within(rowOf(table, 'Omar Haddad')).getByText('Omar Haddad')).toBeTruthy();
  });

  it('shows the account state, the roles with their granter and the MFA answer in words', async () => {
    setup();
    const table = await screen.findByRole('table');
    const rita = rowOf(table, 'Rita Nader');
    const omar = rowOf(table, 'Omar Haddad');
    expect(within(rita).getByText('Active')).toBeTruthy();
    expect(within(rita).getByText('Admin')).toBeTruthy();
    expect(within(rita).getByText('No granting member on record')).toBeTruthy();
    expect(within(rita).getByText('Yes')).toBeTruthy();
    expect(within(omar).getByText('Suspended')).toBeTruthy();
    expect(within(omar).getByText('Moderator')).toBeTruthy();
    expect(within(omar).getAllByText(/Granted by Rita Nader/)).toHaveLength(2);
    expect(within(omar).getByText('No')).toBeTruthy();
    // A tick stands beside "Yes", never alone, and none beside "No".
    expect(within(rita).getByText('Yes').querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(within(omar).getByText('No').querySelector('svg')).toBeNull();
  });

  it('shows the last sign-in and each grant date in Beirut time', async () => {
    setup();
    const table = await screen.findByRole('table');
    const rita = rowOf(table, 'Rita Nader');
    // one <time> for the role's grant, one for the last sign-in (the instant is the same in the fixture)
    const times = within(rita).getAllByTitle('Beirut');
    expect(times).toHaveLength(2);
    for (const time of times)
      expect(time.getAttribute('datetime')).toBe('2026-12-17T08:00:00.000Z');
    // Omar has two grants and no sign-in: two <time> only
    expect(within(rowOf(table, 'Omar Haddad')).getAllByTitle('Beirut')).toHaveLength(2);
  });

  it('says "Never" for a member who has not signed in to the console', async () => {
    setup();
    const table = await screen.findByRole('table');
    expect(within(rowOf(table, 'Omar Haddad')).getByText('Never')).toBeTruthy();
  });

  it('reads an unknown role or account state as a generic label, never the raw value', async () => {
    setup(() =>
      ok([
        {
          ...staff[0],
          account_status: 'frozen',
          roles: [{ role: 'auditor', granted_at: AT, granted_by: null }],
        },
      ]),
    );
    const table = await screen.findByRole('table');
    expect(within(table).queryByText('frozen')).toBeNull();
    expect(within(table).queryByText('auditor')).toBeNull();
    expect(within(table).getByText('Unknown role')).toBeTruthy();
    expect(within(table).getByText('Unknown')).toBeTruthy();
  });

  it('shows no e-mail, role of the member or id', async () => {
    setup();
    await screen.findByRole('table');
    expect(screen.queryByText(ADMIN)).toBeNull();
    expect(document.body.textContent).not.toContain('@');
  });

  it('says so when no one holds a staff role', async () => {
    setup(() => ok([]));
    expect(await screen.findByText('No one holds a staff role.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows the console sentence when the server refuses, and no table', async () => {
    setup(() => refused('forbidden', 403));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

// Grant and revoke (06 §9.6): each is one admin RPC behind the console's ReasonDialog; the server decides every rule.
const t = (key: string, options?: Record<string, unknown>) => consoleI18n.t(key, options);
const MAYA = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const REASON = 'Joins the moderation rota; commitment signed.';

function setupRoles(answers: Record<string, (call: Call) => Answer> = {}) {
  const { client, calls } = fakeClient((call) => {
    const answer = answers[call.name];
    if (answer !== undefined) return answer(call);
    if (call.name === 'admin_list_staff') return ok(staff);
    if (call.name === 'admin_search_users') {
      return ok({
        rows: [{ user_id: MAYA, display_name: 'Maya Khoury', account_status: 'active' }],
        more_results: false,
      });
    }
    throw new Error(`unexpected call ${call.name}`);
  });
  renderPage(client, [{ path: '/staff', element: <StaffPage /> }], '/staff');
  return { named: (name: string) => calls.filter((c) => c.name === name) };
}
const dialog = (name: string) => screen.getByRole('dialog', { name });
const reasonBox = () => screen.getByRole('textbox', { name: t('console.reason.label') });
const confirmIn = (title: string, label: string) =>
  within(dialog(title)).getByRole('button', { name: t(label) });
const revokeTitle = (role: string, name: string) =>
  t('console.staff.revoke.title', { role: t(`console.staff.role.${role}`), name });
const grantTitle = (role: string, name: string) =>
  t('console.staff.grant.dialogTitle', { role: t(`console.staff.role.${role}`), name });

async function openRevoke(role: string, name: string) {
  await screen.findByRole('table');
  fireEvent.click(
    screen.getByRole('button', {
      name: t('console.staff.revoke.title', { role: t(`console.staff.role.${role}`), name }),
    }),
  );
}

async function chooseMaya(role?: string) {
  await screen.findByRole('table');
  fireEvent.change(screen.getByRole('textbox', { name: t('console.sanctions.search.query') }), {
    target: { value: 'Maya' },
  });
  fireEvent.click(screen.getByRole('button', { name: t('console.sanctions.search.submit') }));
  fireEvent.click(
    await screen.findByRole('button', {
      name: t('console.sanctions.search.choose', { name: 'Maya Khoury' }),
    }),
  );
  if (role !== undefined) {
    fireEvent.change(screen.getByRole('combobox', { name: t('console.staff.grant.role') }), {
      target: { value: role },
    });
  }
}

/** Fills the grant dialog's reason and typed word. */
function fillGrant(word = 'GRANT') {
  fireEvent.change(reasonBox(), { target: { value: REASON } });
  fireEvent.change(
    screen.getByRole('textbox', { name: t('console.reason.typeToConfirm', { word: 'GRANT' }) }),
    { target: { value: word } },
  );
}

describe('revoking a role', () => {
  it('revokes through a reason dialog, then reads the list again', async () => {
    const { named } = setupRoles({
      admin_revoke_role: () => ok({ user_id: MOD, role: 'moderator' }),
    });
    await openRevoke('moderator', 'Omar Haddad');
    const title = revokeTitle('moderator', 'Omar Haddad');
    expect(named('admin_revoke_role')).toHaveLength(0);
    expect(confirmIn(title, 'console.staff.revoke.confirm')).toHaveProperty('disabled', true);
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirmIn(title, 'console.staff.revoke.confirm'));
    const status = await screen.findByRole('status');
    expect(status.textContent).toBe(
      t('console.staff.revoke.done', { name: 'Omar Haddad', role: 'Moderator' }),
    );
    expect(named('admin_revoke_role')[0]?.args).toEqual({
      p_user_id: MOD,
      p_role: 'moderator',
      p_reason: REASON,
    });
    await waitFor(() => expect(named('admin_list_staff')).toHaveLength(2));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the refusal in the dialog and keeps the typed reason', async () => {
    let attempts = 0;
    const { named } = setupRoles({
      admin_revoke_role: () => {
        attempts += 1;
        return attempts === 1 ? refused('last_admin', 409) : ok({ user_id: ADMIN, role: 'admin' });
      },
    });
    await openRevoke('admin', 'Rita Nader');
    const title = revokeTitle('admin', 'Rita Nader');
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirmIn(title, 'console.staff.revoke.confirm'));
    expect(await within(dialog(title)).findByText(t('errors.last_admin'))).toBeTruthy();
    expect((reasonBox() as HTMLTextAreaElement).value).toBe(REASON);
    fireEvent.click(confirmIn(title, 'console.staff.revoke.confirm'));
    await screen.findByText(t('console.staff.revoke.done', { name: 'Rita Nader', role: 'Admin' }));
    expect(named('admin_revoke_role')).toHaveLength(2);
  });

  it('reads the list again when the role was already taken away by another admin', async () => {
    const { named } = setupRoles({ admin_revoke_role: () => refused('invalid_state', 409) });
    await openRevoke('moderator', 'Omar Haddad');
    const title = revokeTitle('moderator', 'Omar Haddad');
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirmIn(title, 'console.staff.revoke.confirm'));
    expect(await within(dialog(title)).findByText(t('errors.invalid_state'))).toBeTruthy();
    await waitFor(() => expect(named('admin_list_staff')).toHaveLength(2));
  });

  it('offers no revoke button for a role this build does not know', async () => {
    setupRoles({
      admin_list_staff: () =>
        ok([{ ...staff[0], roles: [{ role: 'auditor', granted_at: AT, granted_by: null }] }]),
    });
    await screen.findByRole('table');
    expect(screen.queryByRole('button', { name: /^Revoke/ })).toBeNull();
  });
});

describe('granting a role', () => {
  it('finds a member, needs the typed word, grants and reads the list again', async () => {
    const { named } = setupRoles({
      admin_grant_role: () => ok({ user_id: MAYA, role: 'admin', granted_at: AT }),
    });
    await chooseMaya('admin');
    expect(
      screen.getByText(t('console.staff.grant.selected', { name: 'Maya Khoury' })),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('console.staff.grant.button') }));
    fillGrant('grant');
    const title = grantTitle('admin', 'Maya Khoury');
    expect(within(dialog(title)).getByText(t('console.staff.grant.confidentiality'))).toBeTruthy();
    expect(confirmIn(title, 'console.staff.grant.confirm')).toHaveProperty('disabled', true);
    fillGrant();
    fireEvent.click(confirmIn(title, 'console.staff.grant.confirm'));
    const status = await screen.findByRole('status');
    expect(status.textContent).toBe(
      t('console.staff.grant.done', { name: 'Maya Khoury', role: 'Admin' }),
    );
    expect(named('admin_grant_role')[0]?.args).toEqual({
      p_user_id: MAYA,
      p_role: 'admin',
      p_reason: REASON,
    });
    await waitFor(() => expect(named('admin_list_staff')).toHaveLength(2));
    // the chosen member is cleared: the next grant starts from a new search
    expect(screen.queryByRole('button', { name: t('console.staff.grant.button') })).toBeNull();
  });

  it('grants moderator unless another role is picked, once however often it is confirmed', async () => {
    const { named } = setupRoles({
      admin_grant_role: () => ok({ user_id: MAYA, role: 'moderator', granted_at: AT }),
    });
    await chooseMaya();
    fireEvent.click(screen.getByRole('button', { name: t('console.staff.grant.button') }));
    fillGrant();
    const confirm = confirmIn(
      grantTitle('moderator', 'Maya Khoury'),
      'console.staff.grant.confirm',
    );
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByRole('status');
    expect(named('admin_grant_role')).toHaveLength(1);
    expect(named('admin_grant_role')[0]?.args).toMatchObject({ p_role: 'moderator' });
  });

  it('shows the refusal in the dialog and keeps the typed reason', async () => {
    setupRoles({ admin_grant_role: () => refused('already_has_role', 409) });
    await chooseMaya();
    fireEvent.click(screen.getByRole('button', { name: t('console.staff.grant.button') }));
    fillGrant();
    const title = grantTitle('moderator', 'Maya Khoury');
    fireEvent.click(confirmIn(title, 'console.staff.grant.confirm'));
    expect(await within(dialog(title)).findByText(t('errors.already_has_role'))).toBeTruthy();
    expect((reasonBox() as HTMLTextAreaElement).value).toBe(REASON);
  });
});
