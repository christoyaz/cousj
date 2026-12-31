// Warn, suspend and their lift on a staff member, on the sanctions page (design 06 §5.3, §9.3): the server lets only an
// admin do it, so the member panel offers the step to an admin alone, and to nobody while the caller's role loads or
// when it cannot be read. A member who is not staff keeps the step for every moderator. The server still decides every
// call. Queried by role and name.
import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { consoleI18n } from '../../i18n';
import { asStaff, fakeClient, ok, refused, renderPage, type Call } from '../reports/testing';
import { SanctionsPage } from './SanctionsPage';

const t = (key: string, options?: Record<string, unknown>) => consoleI18n.t(key, options);
const USER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const ACTION = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const routes = [{ path: '/sanctions', Component: SanctionsPage }];
const PATH = `/sanctions?user=${USER}`;

const member = (staffRoles: string[], over: Record<string, unknown> = {}) => ({
  user_id: USER,
  display_name: 'Maya Khoury',
  account_status: 'active',
  suspended_until: null,
  active_action_id: null,
  staff_roles: staffRoles,
  ...over,
});
const suspended = (staffRoles: string[]) =>
  member(staffRoles, {
    account_status: 'suspended',
    suspended_until: '2026-12-30T10:00:00Z',
    active_action_id: ACTION,
  });
const preview = {
  trips_cancelled: 0,
  bookings_cancelled: 0,
  passengers_affected: 0,
  series_affected: 0,
  held_amount_returned_minor: 0,
  suggested: 'warn',
};

function setup(roles: string[], answer: Record<string, unknown>) {
  const { client, calls } = fakeClient(
    asStaff(roles, (call: Call) => {
      if (call.name === 'admin_get_user') return ok(answer);
      if (call.name === 'admin_preview_sanction') return ok(preview);
      throw new Error(`unexpected call ${call.name}`);
    }),
  );
  renderPage(client, routes, PATH);
  return { named: (name: string) => calls.filter((c) => c.name === name) };
}

const warnRadio = () => screen.queryByRole('radio', { name: t('console.sanctions.step.warn') });
const note = () => screen.queryByText(t('console.sanctions.staffTarget.adminOnly'));
const liftButton = () => screen.queryByRole('button', { name: t('console.sanctions.lift.button') });

afterEach(cleanup);

describe('warn and suspend on a staff member, sanctions page', () => {
  it('hides the step from a moderator and says only an admin can, with no preview read', async () => {
    const { named } = setup(['moderator'], member(['moderator']));
    await screen.findByRole('heading', { name: 'Maya Khoury' });
    expect(await screen.findByText(t('console.sanctions.staffTarget.adminOnly'))).toBeTruthy();
    expect(warnRadio()).toBeNull();
    expect(screen.queryByRole('button', { name: t('console.sanctions.button.warn') })).toBeNull();
    expect(named('admin_preview_sanction')).toHaveLength(0);
  });

  it('shows the step to an admin on a staff member', async () => {
    setup(['admin'], member(['moderator']));
    expect(
      await screen.findByRole('radio', { name: t('console.sanctions.step.warn') }),
    ).toBeTruthy();
    expect(note()).toBeNull();
  });

  it('keeps the step for a moderator on a member who is not staff', async () => {
    setup(['moderator'], member([]));
    expect(
      await screen.findByRole('radio', { name: t('console.sanctions.step.warn') }),
    ).toBeTruthy();
    expect(note()).toBeNull();
  });

  it('hides the lift of a suspension on a staff member from a moderator, and keeps it for an admin', async () => {
    setup(['moderator'], suspended(['moderator']));
    await screen.findByRole('heading', { name: 'Maya Khoury' });
    expect(await screen.findByText(t('console.sanctions.staffTarget.adminOnly'))).toBeTruthy();
    expect(liftButton()).toBeNull();
    cleanup();
    setup(['admin'], suspended(['moderator']));
    expect(
      await screen.findByRole('button', { name: t('console.sanctions.lift.button') }),
    ).toBeTruthy();
  });

  it('keeps the lift of a suspension for a moderator on a member who is not staff', async () => {
    setup(['moderator'], suspended([]));
    expect(
      await screen.findByRole('button', { name: t('console.sanctions.lift.button') }),
    ).toBeTruthy();
  });

  it('shows no step on a staff member while the role loads, nor when it cannot be read', async () => {
    const { client, calls } = fakeClient((call) => {
      if (call.name === 'admin_whoami') return refused('server_error', 500);
      if (call.name === 'admin_get_user') return ok(member(['moderator']));
      throw new Error(`unexpected call ${call.name}`);
    });
    renderPage(client, routes, PATH);
    await screen.findByRole('heading', { name: 'Maya Khoury' });
    expect(warnRadio()).toBeNull();
    await waitFor(() => expect(calls.some((c) => c.name === 'admin_whoami')).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(warnRadio()).toBeNull();
    expect(note()).toBeNull();
    expect(calls.filter((c) => c.name === 'admin_preview_sanction')).toHaveLength(0);
    // With nothing to decide, the white card around the controls is not drawn as an empty box.
    expect(
      document.querySelector('div.shadow-card > div:empty')?.parentElement?.className,
    ).toContain('has-[>:empty]:hidden');
  });
});
