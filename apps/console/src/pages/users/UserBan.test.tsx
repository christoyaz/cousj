// The ban and the lift of a ban on the member page (design 06 §9.3, §9.5; B40 ban #517, lift #526): an admin's step,
// behind the typed word BAN and the server's fresh-sign-in rule (`reauth_required`, 08 §5.9). The page never decides who
// may ban: the server refuses a moderator (`forbidden`), and its sentence is shown. Queried by role and name.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { consoleI18n } from '../../i18n';
import {
  asStaff,
  fakeClient,
  ok,
  refused,
  renderPage,
  type Answer,
  type Call,
} from '../reports/testing';
import { UserDetailPage } from './UserDetailPage';

const t = (key: string, options?: Record<string, unknown>) => consoleI18n.t(key, options);
const ID = '00000000-0000-4000-8000-0000000000a1';
const ACTION = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const LIFT = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const REASON = 'Threatened a rider, confirmed by two reports.';
const detail = (over: Record<string, unknown> = {}) => ({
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
  staff_roles: [],
  ...over,
});
const preview = {
  trips_cancelled: 4,
  bookings_cancelled: 6,
  passengers_affected: 5,
  series_affected: 1,
  held_amount_returned_minor: 0,
  suggested: 'suspend_30d',
};
const applied = {
  action_id: ACTION,
  action: 'ban',
  ends_at: null,
  status: 'banned',
  trips_cancelled: 4,
  bookings_cancelled: 6,
  reports_actioned: 0,
};
const lifted = {
  action_id: LIFT,
  lifts_action_id: ACTION,
  status: 'active',
  suspended_until: null,
};

function setup(answers: Record<string, (call: Call) => Answer>, roles: string[] = ['admin']) {
  const { client, calls } = fakeClient(
    asStaff(roles, (call) => {
      const answer = answers[call.name];
      if (answer === undefined) throw new Error(`unexpected call ${call.name}`);
      return answer(call);
    }),
  );
  renderPage(client, [{ path: '/users/:id', element: <UserDetailPage /> }], `/users/${ID}`);
  return { named: (name: string) => calls.filter((c) => c.name === name) };
}

const banButton = () => screen.findByRole('button', { name: t('console.sanctions.ban.button') });
const dialog = (name: string) => screen.getByRole('dialog', { name });
const reasonBox = () => screen.getByRole('textbox', { name: t('console.reason.label') });
const wordBox = () =>
  screen.getByRole('textbox', { name: t('console.reason.typeToConfirm', { word: 'BAN' }) });
const confirm = (title: string, label: string) =>
  within(dialog(title)).getByRole('button', { name: t(label) });
const banTitle = () => t('console.sanctions.ban.title');
const openBan = async () => {
  await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
  fireEvent.click(await banButton());
};
const requestIds = (calls: Call[]) =>
  calls.map((c) => (c.args as Record<string, unknown>)['p_client_request_id']);

afterEach(cleanup);

describe('banning a member', () => {
  const base = {
    admin_get_user: () => ok(detail()),
    admin_preview_sanction: () => ok(preview),
  };

  it('reads the ban preview only once the dialog is open, and shows what the ban does', async () => {
    const { named } = setup(base);
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    expect(
      named('admin_preview_sanction').filter((c) => JSON.stringify(c.args).includes('"ban"')),
    ).toHaveLength(0);
    fireEvent.click(await banButton());
    await within(dialog(banTitle())).findByText(t('console.sanctions.impact.trips', { count: 4 }));
    expect(named('admin_preview_sanction').at(-1)?.args).toEqual({
      p_user_id: ID,
      p_action: 'ban',
    });
    expect(within(dialog(banTitle())).getByText(t('console.sanctions.ban.summary'))).toBeTruthy();
  });

  it('keeps Confirm off until the reason is long enough and the word BAN is typed exactly', async () => {
    const { named } = setup({ ...base, admin_apply_sanction: () => ok(applied) });
    await openBan();
    const go = () => confirm(banTitle(), 'console.sanctions.ban.confirm');
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    expect(go()).toHaveProperty('disabled', true);
    fireEvent.change(wordBox(), { target: { value: 'ban' } });
    expect(go()).toHaveProperty('disabled', true);
    fireEvent.change(wordBox(), { target: { value: 'BAN' } });
    expect(go()).toHaveProperty('disabled', true);
    fireEvent.click(
      screen.getByRole('radio', { name: t('console.sanctions.category.harassment') }),
    );
    expect(go()).toHaveProperty('disabled', false);
    expect(named('admin_apply_sanction')).toHaveLength(0);
  });

  it('sends the ban with the reason, the message and one request id, then reads the member again', async () => {
    let account = detail();
    const { named } = setup({
      ...base,
      admin_get_user: () => ok(account),
      admin_apply_sanction: () => {
        account = detail({ account_status: 'banned', active_action_id: ACTION });
        return ok(applied);
      },
    });
    await openBan();
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.change(screen.getByRole('textbox', { name: t('console.reason.userMessage') }), {
      target: { value: 'Your account is closed.' },
    });
    fireEvent.change(wordBox(), { target: { value: 'BAN' } });
    fireEvent.click(
      screen.getByRole('radio', { name: t('console.sanctions.category.harassment') }),
    );
    fireEvent.click(confirm(banTitle(), 'console.sanctions.ban.confirm'));
    const status = await screen.findByRole('status');
    expect(status.textContent).toContain(t('console.sanctions.ban.done'));
    expect(named('admin_apply_sanction')[0]?.args).toMatchObject({
      p_user_id: ID,
      p_action: 'ban',
      p_reason: REASON,
      p_user_message: 'Your account is closed.',
      p_report_ids: [],
    });
    expect(named('admin_apply_sanction')).toHaveLength(1);
    await screen.findByRole('button', { name: t('console.sanctions.ban.lift.button') });
    expect(screen.queryByRole('button', { name: t('console.sanctions.ban.button') })).toBeNull();
    expect(named('admin_get_user')).toHaveLength(2);
  });

  it('says "sign in again" when the server wants a fresh sign-in, keeps the dialog, and replays the request id', async () => {
    let attempts = 0;
    const { named } = setup({
      ...base,
      admin_apply_sanction: () =>
        ++attempts === 1 ? refused('reauth_required', 401) : ok(applied),
    });
    await openBan();
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.change(wordBox(), { target: { value: 'BAN' } });
    fireEvent.click(
      screen.getByRole('radio', { name: t('console.sanctions.category.harassment') }),
    );
    fireEvent.click(confirm(banTitle(), 'console.sanctions.ban.confirm'));
    await within(dialog(banTitle())).findByText(t('errors.reauth_required'));
    expect((reasonBox() as HTMLTextAreaElement).value).toBe(REASON);
    expect((wordBox() as HTMLInputElement).value).toBe('BAN');
    fireEvent.click(confirm(banTitle(), 'console.sanctions.ban.confirm'));
    await screen.findByText(t('console.sanctions.ban.done'));
    const ids = requestIds(named('admin_apply_sanction'));
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it('shows the server sentence when it refuses (the role changed after the page read it), and writes nothing else', async () => {
    const { named } = setup({ ...base, admin_apply_sanction: () => refused('forbidden', 403) });
    await openBan();
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.change(wordBox(), { target: { value: 'BAN' } });
    fireEvent.click(
      screen.getByRole('radio', { name: t('console.sanctions.category.harassment') }),
    );
    fireEvent.click(confirm(banTitle(), 'console.sanctions.ban.confirm'));
    await within(dialog(banTitle())).findByText(t('errors.forbidden'));
    expect(named('admin_apply_sanction')).toHaveLength(1);
  });

  it('forgets a refusal when the dialog is closed and opened again', async () => {
    setup({ ...base, admin_apply_sanction: () => refused('forbidden', 403) });
    await openBan();
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.change(wordBox(), { target: { value: 'BAN' } });
    fireEvent.click(
      screen.getByRole('radio', { name: t('console.sanctions.category.harassment') }),
    );
    fireEvent.click(confirm(banTitle(), 'console.sanctions.ban.confirm'));
    await within(dialog(banTitle())).findByText(t('errors.forbidden'));
    fireEvent.click(
      within(dialog(banTitle())).getByRole('button', { name: t('console.reason.cancel') }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(await banButton());
    expect(within(dialog(banTitle())).queryByText(t('errors.forbidden'))).toBeNull();
  });

  it('sends one request however fast Confirm is pressed twice', async () => {
    const { named } = setup({ ...base, admin_apply_sanction: () => ok(applied) });
    await openBan();
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.change(wordBox(), { target: { value: 'BAN' } });
    fireEvent.click(
      screen.getByRole('radio', { name: t('console.sanctions.category.harassment') }),
    );
    const go = confirm(banTitle(), 'console.sanctions.ban.confirm');
    // Both clicks land before the page draws again, so the button is not yet disabled for the second.
    act(() => {
      go.click();
      go.click();
    });
    await screen.findByText(t('console.sanctions.ban.done'));
    expect(named('admin_apply_sanction')).toHaveLength(1);
  });

  it('offers the ban to a suspended member, and to no banned, deleting or deleted account', async () => {
    setup({
      ...base,
      admin_get_user: () =>
        ok(detail({ account_status: 'suspended', suspended_until: '2026-12-25T09:00:00+00:00' })),
    });
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    expect(await banButton()).toBeTruthy();
    for (const status of ['banned', 'deleting', 'deleted']) {
      cleanup();
      setup({ ...base, admin_get_user: () => ok(detail({ account_status: status })) });
      await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
      expect(screen.queryByRole('button', { name: t('console.sanctions.ban.button') })).toBeNull();
    }
  });
});

describe('lifting a ban', () => {
  const banned = (id: string | null) => detail({ account_status: 'banned', active_action_id: id });
  const liftTitle = () => t('console.sanctions.ban.lift.title');

  it('lifts the standing ban with the reason and one request id, then reads the member again', async () => {
    let account = banned(ACTION);
    const { named } = setup({
      admin_get_user: () => ok(account),
      admin_lift_sanction: () => {
        account = detail();
        return ok(lifted);
      },
    });
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    expect(screen.queryByRole('button', { name: t('console.sanctions.lift.button') })).toBeNull();
    fireEvent.click(
      await screen.findByRole('button', { name: t('console.sanctions.ban.lift.button') }),
    );
    fireEvent.change(reasonBox(), { target: { value: 'Mistaken identity, confirmed.' } });
    fireEvent.click(confirm(liftTitle(), 'console.sanctions.ban.lift.confirm'));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain(
        t('console.sanctions.ban.lift.done', { status: t('console.sanctions.status.active') }),
      ),
    );
    expect(named('admin_lift_sanction')[0]?.args).toMatchObject({
      p_moderation_action_id: ACTION,
      p_reason: 'Mistaken identity, confirmed.',
    });
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: t('console.sanctions.ban.lift.button') }),
      ).toBeNull(),
    );
    expect(named('admin_get_user')).toHaveLength(2);
  });

  it('shows "sign in again" and keeps the dialog when the server wants a fresh sign-in', async () => {
    let attempts = 0;
    const { named } = setup({
      admin_get_user: () => ok(banned(ACTION)),
      admin_lift_sanction: () => (++attempts === 1 ? refused('reauth_required', 401) : ok(lifted)),
    });
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    fireEvent.click(
      await screen.findByRole('button', { name: t('console.sanctions.ban.lift.button') }),
    );
    fireEvent.change(reasonBox(), { target: { value: 'Mistaken identity, confirmed.' } });
    fireEvent.click(confirm(liftTitle(), 'console.sanctions.ban.lift.confirm'));
    await within(dialog(liftTitle())).findByText(t('errors.reauth_required'));
    fireEvent.click(confirm(liftTitle(), 'console.sanctions.ban.lift.confirm'));
    await screen.findByText(
      t('console.sanctions.ban.lift.done', { status: t('console.sanctions.status.active') }),
    );
    const ids = requestIds(named('admin_lift_sanction'));
    expect(ids[0]).toBe(ids[1]);
  });

  it('offers no lift for a banned account without a standing action', async () => {
    setup({ admin_get_user: () => ok(banned(null)) });
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    expect(
      screen.queryByRole('button', { name: t('console.sanctions.ban.lift.button') }),
    ).toBeNull();
  });
});

describe('who sees the ban controls (the page only hints; the server decides)', () => {
  const banned = detail({ account_status: 'banned', active_action_id: ACTION });
  const liftButton = () =>
    screen.queryByRole('button', { name: t('console.sanctions.ban.lift.button') });
  const banButtonOrNull = () =>
    screen.queryByRole('button', { name: t('console.sanctions.ban.button') });
  const suspendedMember = detail({ account_status: 'suspended', active_action_id: ACTION });

  it('shows an admin the Ban button and the lift of a ban', async () => {
    setup({ admin_get_user: () => ok(detail()), admin_preview_sanction: () => ok(preview) });
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    expect(
      await screen.findByRole('button', { name: t('console.sanctions.ban.button') }),
    ).toBeTruthy();
    cleanup();
    setup({ admin_get_user: () => ok(banned) });
    expect(
      await screen.findByRole('button', { name: t('console.sanctions.ban.lift.button') }),
    ).toBeTruthy();
  });

  it('shows a moderator no Ban button, and the warn step is still there', async () => {
    const { named } = setup(
      { admin_get_user: () => ok(detail()), admin_preview_sanction: () => ok(preview) },
      ['moderator'],
    );
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    await waitFor(() => expect(named('admin_whoami')).toHaveLength(1));
    expect(
      await screen.findByRole('radio', { name: t('console.sanctions.step.warn') }),
    ).toBeTruthy();
    expect(banButtonOrNull()).toBeNull();
  });

  it('shows a moderator no lift of a ban but says only an admin can, and still lifts a suspension', async () => {
    const { named } = setup({ admin_get_user: () => ok(banned) }, ['moderator']);
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    expect(await screen.findByText(t('console.sanctions.ban.lift.adminOnly'))).toBeTruthy();
    expect(liftButton()).toBeNull();
    expect(named('admin_lift_sanction')).toHaveLength(0);
    cleanup();
    setup(
      { admin_get_user: () => ok(suspendedMember), admin_preview_sanction: () => ok(preview) },
      ['moderator'],
    );
    expect(
      await screen.findByRole('button', { name: t('console.sanctions.lift.button') }),
    ).toBeTruthy();
    expect(screen.queryByText(t('console.sanctions.ban.lift.adminOnly'))).toBeNull();
  });

  it('shows no admin-only control while the caller is unknown, or when their read fails', async () => {
    const { client } = fakeClient((call) => {
      if (call.name === 'admin_whoami') return refused('server_error', 500);
      if (call.name === 'admin_get_user')
        return ok(detail({ account_status: 'banned', active_action_id: ACTION }));
      throw new Error(`unexpected call ${call.name}`);
    });
    renderPage(client, [{ path: '/users/:id', element: <UserDetailPage /> }], `/users/${ID}`);
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(liftButton()).toBeNull();
    expect(banButtonOrNull()).toBeNull();
    expect(screen.queryByText(t('console.sanctions.ban.lift.adminOnly'))).toBeNull();
  });
});
