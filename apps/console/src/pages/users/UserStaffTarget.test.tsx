// Warn and suspend on a staff member (design 06 §5.3, §9.5): the server lets only an admin do it, so the member page
// offers the step to an admin alone, and to nobody while the caller's role loads or when it cannot be read. A member
// who is not staff keeps the step for every moderator. The server still decides every call. Queried by role and name.
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { consoleI18n } from '../../i18n';
import { asStaff, fakeClient, ok, refused, renderPage, type Call } from '../reports/testing';
import { UserDetailPage } from './UserDetailPage';

const t = (key: string, options?: Record<string, unknown>) => consoleI18n.t(key, options);
const ID = '00000000-0000-4000-8000-0000000000b2';
const detail = (staffRoles: string[]): Record<string, unknown> => ({
  user_id: ID,
  display_name: 'Maya Khoury',
  faculty: null,
  account_status: 'active',
  suspended_until: null,
  active_action_id: null,
  member_since: '2026-09-14',
  last_sign_in: '2026-12-17',
  verified: false,
  verified_on: null,
  attestations: { age_18_plus: null, driving: null, charter: null },
  reports: { received: 0, filed: 0 },
  reliability: { window_months: 12, no_shows: 0, late_cancellations: 0 },
  blocks: { system_cancellations: 0 },
  staff_roles: staffRoles,
});
const preview = {
  trips_cancelled: 0,
  bookings_cancelled: 0,
  passengers_affected: 0,
  series_affected: 0,
  held_amount_returned_minor: 0,
  suggested: 'warn',
};

const ACTION = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const suspended = (staffRoles: string[]) => ({
  ...detail(staffRoles),
  account_status: 'suspended',
  suspended_until: '2026-12-30T10:00:00Z',
  active_action_id: ACTION,
});

function setup(staffRoles: string[], roles: string[], member = detail(staffRoles)) {
  const { client, calls } = fakeClient(
    asStaff(roles, (call: Call) => {
      if (call.name === 'admin_get_user') return ok(member);
      if (call.name === 'admin_preview_sanction') return ok(preview);
      throw new Error(`unexpected call ${call.name}`);
    }),
  );
  renderPage(client, [{ path: '/users/:id', element: <UserDetailPage /> }], `/users/${ID}`);
  return { named: (name: string) => calls.filter((c) => c.name === name) };
}

const warnRadio = () => screen.queryByRole('radio', { name: t('console.sanctions.step.warn') });
const note = () => screen.queryByText(t('console.sanctions.staffTarget.adminOnly'));

afterEach(cleanup);

describe('warn and suspend on a staff member', () => {
  it('hides the step from a moderator and says only an admin can, with no preview read', async () => {
    const { named } = setup(['moderator'], ['moderator']);
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    expect(await screen.findByText(t('console.sanctions.staffTarget.adminOnly'))).toBeTruthy();
    expect(warnRadio()).toBeNull();
    expect(screen.queryByRole('button', { name: t('console.sanctions.button.warn') })).toBeNull();
    expect(named('admin_preview_sanction')).toHaveLength(0);
  });

  it('shows the step to an admin on a staff member', async () => {
    setup(['moderator'], ['admin']);
    expect(
      await screen.findByRole('radio', { name: t('console.sanctions.step.warn') }),
    ).toBeTruthy();
    expect(note()).toBeNull();
  });

  it('keeps the step for a moderator on a member who is not staff', async () => {
    setup([], ['moderator']);
    expect(
      await screen.findByRole('radio', { name: t('console.sanctions.step.warn') }),
    ).toBeTruthy();
    expect(note()).toBeNull();
  });

  it('hides the lift of a suspension on a staff member from a moderator, and keeps it for an admin', async () => {
    setup(['moderator'], ['moderator'], suspended(['moderator']));
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    expect(await screen.findByText(t('console.sanctions.staffTarget.adminOnly'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('console.sanctions.lift.button') })).toBeNull();
    cleanup();
    setup(['moderator'], ['admin'], suspended(['moderator']));
    expect(
      await screen.findByRole('button', { name: t('console.sanctions.lift.button') }),
    ).toBeTruthy();
  });

  it('keeps the lift of a suspension for a moderator on a member who is not staff', async () => {
    setup([], ['moderator'], suspended([]));
    expect(
      await screen.findByRole('button', { name: t('console.sanctions.lift.button') }),
    ).toBeTruthy();
  });

  it('shows no step on a staff member while the role loads, nor when it cannot be read', async () => {
    const { client, calls } = fakeClient((call) => {
      if (call.name === 'admin_whoami') return refused('server_error', 500);
      if (call.name === 'admin_get_user') return ok(detail(['moderator']));
      throw new Error(`unexpected call ${call.name}`);
    });
    renderPage(client, [{ path: '/users/:id', element: <UserDetailPage /> }], `/users/${ID}`);
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    expect(warnRadio()).toBeNull();
    await waitFor(() => expect(calls.some((c) => c.name === 'admin_whoami')).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(warnRadio()).toBeNull();
    expect(note()).toBeNull();
    expect(calls.filter((c) => c.name === 'admin_preview_sanction')).toHaveLength(0);
  });
});
