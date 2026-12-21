// C06 Staff and roles, read side (design 06 §9.6): one row per staff member with the name, account state, roles with
// who granted them and when, the last console sign-in and whether MFA is enrolled. Queried by role and name
// (09 §4.10). The server's answer is faked at the client; the typed call is tested in @cousj/api-client.
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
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
