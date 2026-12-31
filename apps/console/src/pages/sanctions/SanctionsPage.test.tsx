// The sanctions page, read side (design 06 §9.3, DS-08): find a member, read the account, preview a step. Queried by role
// and name (09 §4.10); the page shows only a name, an account state and counts, never an e-mail.
import { focusManager } from '@tanstack/react-query';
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
import { SanctionsPage } from './SanctionsPage';

const t = (key: string, options?: Record<string, unknown>) => consoleI18n.t(key, options);
const USER = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const ACTION = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const REASON = 'Asked a rider for cash twice.';
const REPORT = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const routes = [{ path: '/sanctions', Component: SanctionsPage }];

const member = (over: Record<string, unknown> = {}) => ({
  user_id: USER,
  display_name: 'Maya Khoury',
  account_status: 'active',
  suspended_until: null,
  staff_roles: [] as string[],
  email: 'maya@demo.usj.test',
  ...over,
});
const preview = (over: Record<string, unknown> = {}) => ({
  trips_cancelled: 2,
  bookings_cancelled: 3,
  passengers_affected: 2,
  series_affected: 1,
  held_amount_returned_minor: 0,
  suggested: 'suspend_7d',
  ...over,
});
function setup(
  answers: Record<string, (call: Call) => Answer>,
  path: string,
  roles: string[] = ['admin'],
) {
  const { client, calls } = fakeClient(
    asStaff(roles, (call) => {
      const answer = answers[call.name];
      if (answer === undefined) throw new Error(`unexpected call ${call.name}`);
      return answer(call);
    }),
  );
  const router = renderPage(client, routes, path);
  return { calls, router, named: (name: string) => calls.filter((c) => c.name === name) };
}

const base = {
  admin_get_user: () => ok(member()),
  admin_preview_sanction: () => ok(preview()),
};
const memberPath = `/sanctions?user=${USER}&report=${REPORT}`;
const radio = (key: string) => screen.getByRole('radio', { name: t(key) });

afterEach(cleanup);

describe('finding a member', () => {
  it('searches by name, lists the hits and opens the chosen member', async () => {
    const { named, router } = setup(
      {
        ...base,
        admin_search_users: () =>
          ok({
            rows: [{ user_id: USER, display_name: 'Maya Khoury', account_status: 'active' }],
            more_results: true,
          }),
      },
      `/sanctions?report=${REPORT}`,
    );
    expect(screen.getByRole('heading', { name: t('console.sanctions.title') })).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: t('console.sanctions.search.query') }), {
      target: { value: 'Maya' },
    });
    fireEvent.click(screen.getByRole('button', { name: t('console.sanctions.search.submit') }));
    const hit = await screen.findByRole('button', {
      name: t('console.sanctions.search.choose', { name: 'Maya Khoury' }),
    });
    expect(named('admin_search_users')[0]?.args).toEqual({ p_mode: 'name', p_query: 'Maya' });
    expect(screen.getByText(t('console.sanctions.search.more'))).toBeTruthy();
    fireEvent.click(hit);
    await screen.findByText('Maya Khoury');
    expect(router.state.location.search).toBe(`?report=${REPORT}&user=${USER}`);
  });

  it('shows the search again for a user that is not an id, and says when nothing matches', async () => {
    const { named } = setup(
      { ...base, admin_search_users: () => ok({ rows: [], more_results: false }) },
      '/sanctions?user=not-an-id',
    );
    expect(named('admin_get_user')).toHaveLength(0);
    fireEvent.change(screen.getByRole('combobox', { name: t('console.sanctions.search.mode') }), {
      target: { value: 'email' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: t('console.sanctions.search.query') }), {
      target: { value: 'nobody@demo.usj.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: t('console.sanctions.search.submit') }));
    await screen.findByText(t('console.sanctions.search.none'));
    expect(named('admin_search_users')[0]?.args).toEqual({
      p_mode: 'email',
      p_query: 'nobody@demo.usj.test',
    });
  });
});

describe('the member and the preview', () => {
  it('shows the account, the ladder hint and what each step does; never an e-mail', async () => {
    const { named } = setup(base, memberPath);
    await screen.findByText('Maya Khoury');
    expect(
      screen.getByText(
        t('console.sanctions.member.account', { status: t('console.sanctions.status.active') }),
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/demo\.usj\.test/)).toBeNull();
    expect(await screen.findByText(/Suggested next step: Suspension, 7 days/)).toBeTruthy();
    expect(named('admin_preview_sanction')[0]?.args).toEqual({ p_user_id: USER, p_action: 'warn' });
    expect(screen.getByText(t('console.sanctions.impact.warn'))).toBeTruthy();

    fireEvent.click(radio('console.sanctions.step.suspend_7d'));
    await screen.findByText(t('console.sanctions.impact.trips', { count: 2 }));
    expect(screen.getByText(t('console.sanctions.impact.bookings', { count: 3 }))).toBeTruthy();
    expect(screen.getByText(t('console.sanctions.impact.passengers', { count: 2 }))).toBeTruthy();
    expect(screen.getByText(t('console.sanctions.impact.series', { count: 1 }))).toBeTruthy();
    expect(screen.getByText(t('console.sanctions.impact.reports', { count: 1 }))).toBeTruthy();
    expect(named('admin_preview_sanction')[1]?.args).toEqual({
      p_user_id: USER,
      p_action: 'suspend_7d',
    });
  });

  it('offers no step for a banned account, and a refused read shows the server sentence', async () => {
    setup({ ...base, admin_get_user: () => ok(member({ account_status: 'banned' })) }, memberPath);
    await screen.findByText(t('console.sanctions.member.closed'));
    expect(screen.queryByRole('radio')).toBeNull();
    cleanup();
    setup({ admin_get_user: () => refused('forbidden', 403) }, memberPath);
    expect((await screen.findByRole('alert')).textContent).toBe(t('errors.forbidden'));
  });
});

describe('the member read', () => {
  it('reads the member and the preview once, however often the window regains focus', async () => {
    const { named } = setup(base, memberPath);
    await screen.findByText(/Suggested next step/);
    for (let i = 0; i < 3; i++) {
      act(() => focusManager.setFocused(false));
      act(() => focusManager.setFocused(true));
    }
    await act(() => new Promise((done) => setTimeout(done, 30)));
    expect(named('admin_get_user')).toHaveLength(1);
    expect(named('admin_preview_sanction')).toHaveLength(1);
  });

  const refocus = async () => {
    for (let i = 0; i < 2; i++) {
      act(() => focusManager.setFocused(false));
      act(() => focusManager.setFocused(true));
    }
    await act(() => new Promise((done) => setTimeout(done, 30)));
  };

  it('does not send a refused member read again when the window regains focus', async () => {
    const { named } = setup({ admin_get_user: () => refused('rate_limited', 429) }, memberPath);
    await screen.findByRole('alert');
    await refocus();
    expect(named('admin_get_user')).toHaveLength(1);
  });

  it('does not send a refused preview again when the window regains focus', async () => {
    const { named } = setup(
      { ...base, admin_preview_sanction: () => refused('rate_limited', 429) },
      memberPath,
    );
    await screen.findByText('Maya Khoury');
    await waitFor(() => expect(named('admin_preview_sanction')).toHaveLength(1));
    await refocus();
    expect(named('admin_preview_sanction')).toHaveLength(1);
  });

  it('does not send a refused search again when the window regains focus', async () => {
    const { named } = setup(
      { admin_search_users: () => refused('rate_limited', 429) },
      '/sanctions',
    );
    fireEvent.change(screen.getByRole('textbox', { name: t('console.sanctions.search.query') }), {
      target: { value: 'Maya' },
    });
    fireEvent.click(screen.getByRole('button', { name: t('console.sanctions.search.submit') }));
    await screen.findByRole('alert');
    await refocus();
    expect(named('admin_search_users')).toHaveLength(1);
  });

  it('starts each member on the warning and shows the end of a suspension', async () => {
    const { router } = setup(
      {
        ...base,
        admin_get_user: (call) =>
          ok(
            member({
              user_id: (call.args as { p_user_id: string }).p_user_id,
              account_status: 'suspended',
              suspended_until: '2026-12-25T10:00:00+00:00',
            }),
          ),
      },
      memberPath,
    );
    await screen.findByText(t('console.sanctions.member.suspendedUntil'), { exact: false });
    fireEvent.click(radio('console.sanctions.step.suspend_30d'));
    const other = '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b';
    await act(() => router.navigate(`/sanctions?user=${other}`));
    await screen.findByText(t('console.sanctions.member.suspendedUntil'), { exact: false });
    expect((radio('console.sanctions.step.warn') as HTMLInputElement).checked).toBe(true);
  });

  it('says so when no member has the id, and offers no step for a deleting account', async () => {
    setup({ ...base, admin_get_user: () => refused('not_found', 404) }, memberPath);
    expect((await screen.findByRole('alert')).textContent).toBe(
      t('console.sanctions.member.notFound'),
    );
    cleanup();
    setup(
      { ...base, admin_get_user: () => ok(member({ account_status: 'deleting' })) },
      memberPath,
    );
    await screen.findByText(t('console.sanctions.member.closed'));
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('shows the server sentence when the preview is refused', async () => {
    setup({ ...base, admin_preview_sanction: () => refused('involved_party', 403) }, memberPath);
    expect(await screen.findByText(t('errors.involved_party'))).toBeTruthy();
    expect(screen.queryByRole('heading', { name: t('console.sanctions.impact.title') })).toBeNull();
  });
});

describe('the report links', () => {
  it('counts only well-formed, distinct report ids, at most 20, as what the step would close', async () => {
    const ids = Array.from(
      { length: 22 },
      (_, i) => `7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d${String(i).padStart(2, '0')}`,
    );
    const query = ['x', REPORT, REPORT, ...ids].map((id) => `report=${id}`).join('&');
    setup(base, `/sanctions?user=${USER}&${query}`);
    expect(
      await screen.findByText(t('console.sanctions.impact.reports', { count: 20 })),
    ).toBeTruthy();
  });
});

const applied = (over: Record<string, unknown> = {}) => ({
  action_id: ACTION,
  action: 'warn',
  ends_at: null,
  status: 'active',
  trips_cancelled: 0,
  bookings_cancelled: 0,
  reports_actioned: 1,
  ...over,
});
const dialog = (name: string) => screen.getByRole('dialog', { name });
const reasonBox = () => screen.getByRole('textbox', { name: t('console.reason.label') });
const confirmIn = (title: string, label: string) =>
  within(dialog(title)).getByRole('button', { name: t(label) });
const button = (key: string) => screen.getByRole('button', { name: t(key) });

async function openStep(key: string) {
  await screen.findByText('Maya Khoury');
  await waitFor(() => expect(button(key)).toHaveProperty('disabled', false));
  fireEvent.click(button(key));
}

describe('warning', () => {
  it('sends the reason, the optional message, the reports and one request id, then says what was done', async () => {
    const { named } = setup({ ...base, admin_apply_sanction: () => ok(applied()) }, memberPath);
    await openStep('console.sanctions.button.warn');
    const title = t('console.sanctions.button.warn');
    expect(
      within(dialog(title)).getByText(t('console.sanctions.impact.reports', { count: 1 })),
    ).toBeTruthy();
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.change(screen.getByRole('textbox', { name: t('console.reason.userMessage') }), {
      target: { value: 'Please keep it civil.' },
    });
    expect(confirmIn(title, 'console.sanctions.confirm.warn').className).not.toContain(
      'bg-destructive',
    );
    fireEvent.click(confirmIn(title, 'console.sanctions.confirm.warn'));
    const status = await screen.findByRole('status');
    expect(status.textContent).toContain(t('console.sanctions.done.warn'));
    expect(status.textContent).toContain(t('console.sanctions.impact.reports', { count: 1 }));
    const args = named('admin_apply_sanction')[0]?.args as Record<string, unknown>;
    expect(args).toMatchObject({
      p_user_id: USER,
      p_action: 'warn',
      p_reason: REASON,
      p_user_message: 'Please keep it civil.',
      p_report_ids: [REPORT],
    });
    expect(args['p_client_request_id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the dialog and its text when the server refuses, and replays the same request id', async () => {
    let attempts = 0;
    const { named } = setup(
      {
        ...base,
        admin_apply_sanction: () =>
          ++attempts === 1 ? refused('involved_party', 403) : ok(applied()),
      },
      memberPath,
    );
    await openStep('console.sanctions.button.warn');
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    const title = t('console.sanctions.button.warn');
    fireEvent.click(confirmIn(title, 'console.sanctions.confirm.warn'));
    await screen.findByText(t('errors.involved_party'));
    expect((reasonBox() as HTMLTextAreaElement).value).toBe(REASON);
    fireEvent.click(confirmIn(title, 'console.sanctions.confirm.warn'));
    await screen.findByText(t('console.sanctions.done.warn'));
    const ids = named('admin_apply_sanction').map(
      (c) => (c.args as Record<string, unknown>)['p_client_request_id'],
    );
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it('does not let a short reason through', async () => {
    const { named } = setup({ ...base, admin_apply_sanction: () => ok(applied()) }, memberPath);
    await openStep('console.sanctions.button.warn');
    fireEvent.change(reasonBox(), { target: { value: 'too short' } });
    expect(
      confirmIn(t('console.sanctions.button.warn'), 'console.sanctions.confirm.warn'),
    ).toHaveProperty('disabled', true);
    expect(named('admin_apply_sanction')).toHaveLength(0);
  });
});

describe('suspending and lifting', () => {
  const suspendedAnswer = applied({
    action: 'suspend_7d',
    ends_at: '2026-12-25T10:00:00+00:00',
    status: 'suspended',
    trips_cancelled: 2,
    bookings_cancelled: 3,
  });
  const standing = (id: string | null) =>
    member({
      account_status: 'suspended',
      suspended_until: '2026-12-25T10:00:00+00:00',
      active_action_id: id,
    });

  it('suspends for 7 days, reads the member again, then lifts the standing suspension', async () => {
    let account: Record<string, unknown> = member();
    const { named } = setup(
      {
        ...base,
        admin_get_user: () => ok(account),
        admin_apply_sanction: () => {
          account = standing(ACTION);
          return ok(suspendedAnswer);
        },
        admin_lift_sanction: () => {
          account = member();
          return ok({
            action_id: REPORT,
            lifts_action_id: ACTION,
            status: 'active',
            suspended_until: null,
          });
        },
      },
      `/sanctions?user=${USER}`,
    );
    await screen.findByText('Maya Khoury');
    expect(screen.queryByRole('button', { name: t('console.sanctions.lift.button') })).toBeNull();
    fireEvent.click(radio('console.sanctions.step.suspend_7d'));
    await screen.findByText(t('console.sanctions.impact.trips', { count: 2 }));
    fireEvent.click(button('console.sanctions.button.suspend_7d'));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    const confirm = () =>
      confirmIn(t('console.sanctions.button.suspend_7d'), 'console.sanctions.confirm.suspend');
    expect(confirm().className).toContain('bg-destructive');
    // The member is shown a category, so none is picked for the moderator and none is no answer (S0-82).
    for (const code of ['unsafeDriving', 'harassment', 'falseInformation', 'noShows', 'other']) {
      expect(radio(`console.sanctions.category.${code}`)).toHaveProperty('checked', false);
    }
    expect(confirm()).toHaveProperty('disabled', true);
    fireEvent.click(radio('console.sanctions.category.falseInformation'));
    fireEvent.click(confirm());
    const status = await screen.findByRole('status');
    expect(status.textContent).toContain(t('console.sanctions.done.suspend'));
    expect(status.textContent).toContain(t('console.sanctions.impact.trips', { count: 2 }));
    expect(named('admin_apply_sanction')[0]?.args).toMatchObject({
      p_action: 'suspend_7d',
      p_reason_code: 'false_information',
      p_report_ids: [],
    });

    fireEvent.click(
      await screen.findByRole('button', { name: t('console.sanctions.lift.button') }),
    );
    fireEvent.change(reasonBox(), { target: { value: 'Mistaken identity, confirmed.' } });
    fireEvent.click(confirmIn(t('console.sanctions.lift.title'), 'console.sanctions.lift.confirm'));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain(
        t('console.sanctions.lift.done', { status: t('console.sanctions.status.active') }),
      ),
    );
    expect(named('admin_lift_sanction')[0]?.args).toMatchObject({
      p_moderation_action_id: ACTION,
      p_reason: 'Mistaken identity, confirmed.',
    });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: t('console.sanctions.lift.button') })).toBeNull(),
    );
  });

  it('lifts a suspension an earlier action set, and shows a refusal in the dialog', async () => {
    let attempts = 0;
    const { named } = setup(
      {
        ...base,
        admin_get_user: () => ok(standing(ACTION)),
        admin_lift_sanction: () =>
          ++attempts === 1
            ? refused('invalid_state', 409)
            : ok({
                action_id: REPORT,
                lifts_action_id: ACTION,
                status: 'active',
                suspended_until: null,
              }),
      },
      `/sanctions?user=${USER}`,
    );
    await screen.findByText('Maya Khoury');
    fireEvent.click(button('console.sanctions.lift.button'));
    fireEvent.change(reasonBox(), { target: { value: 'Mistaken identity, confirmed.' } });
    const lift = () =>
      confirmIn(t('console.sanctions.lift.title'), 'console.sanctions.lift.confirm');
    fireEvent.click(lift());
    await screen.findByText(t('errors.invalid_state'));
    fireEvent.click(lift());
    await screen.findByText(
      t('console.sanctions.lift.done', { status: t('console.sanctions.status.active') }),
    );
    const ids = named('admin_lift_sanction').map(
      (c) => (c.args as Record<string, unknown>)['p_client_request_id'],
    );
    expect(ids[0]).toBe(ids[1]);
  });

  it('offers no lift without a standing sanction, or for an account that is not suspended', async () => {
    setup({ ...base, admin_get_user: () => ok(standing(null)) }, `/sanctions?user=${USER}`);
    await screen.findByText('Maya Khoury');
    expect(screen.queryByRole('button', { name: t('console.sanctions.lift.button') })).toBeNull();
    cleanup();
    setup(
      { ...base, admin_get_user: () => ok(member({ active_action_id: ACTION })) },
      `/sanctions?user=${USER}`,
    );
    await screen.findByText('Maya Khoury');
    expect(screen.queryByRole('button', { name: t('console.sanctions.lift.button') })).toBeNull();
  });
});

describe('banning from the sanctions page', () => {
  it('shows a moderator the steps but no Ban button (the server would refuse it)', async () => {
    const { named } = setup(base, memberPath, ['moderator']);
    await screen.findByText('Maya Khoury');
    await waitFor(() => expect(named('admin_whoami')).toHaveLength(1));
    expect(radio('console.sanctions.step.warn')).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('console.sanctions.ban.button') })).toBeNull();
  });

  it('shows an admin the Ban button', async () => {
    setup(base, memberPath);
    await screen.findByText('Maya Khoury');
    expect(
      await screen.findByRole('button', { name: t('console.sanctions.ban.button') }),
    ).toBeTruthy();
  });

  it('names the report the ban closes and sends it with the ban', async () => {
    const { named } = setup(
      {
        ...base,
        admin_apply_sanction: () =>
          ok(applied({ action: 'ban', status: 'banned', ends_at: null, reports_actioned: 1 })),
      },
      memberPath,
    );
    await screen.findByText('Maya Khoury');
    fireEvent.click(await screen.findByRole('button', { name: t('console.sanctions.ban.button') }));
    const title = t('console.sanctions.ban.title');
    await within(dialog(title)).findByText(t('console.sanctions.impact.reports', { count: 1 }));
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.change(
      screen.getByRole('textbox', { name: t('console.reason.typeToConfirm', { word: 'BAN' }) }),
      { target: { value: 'BAN' } },
    );
    fireEvent.click(radio('console.sanctions.category.harassment'));
    expect(confirmIn(title, 'console.sanctions.ban.confirm').className).toContain('bg-destructive');
    fireEvent.click(confirmIn(title, 'console.sanctions.ban.confirm'));
    const status = await screen.findByRole('status');
    expect(status.textContent).toContain(t('console.sanctions.ban.done'));
    expect(named('admin_apply_sanction')[0]?.args).toMatchObject({
      p_action: 'ban',
      p_reason_code: 'harassment',
      p_report_ids: [REPORT],
    });
  });
});

describe('one step after another', () => {
  it('names the member in the dialog, and sends the closed reports only once, with a new request id', async () => {
    const { named, router } = setup(
      { ...base, admin_apply_sanction: () => ok(applied()) },
      memberPath,
    );
    await openStep('console.sanctions.button.warn');
    const title = t('console.sanctions.button.warn');
    expect(
      within(dialog(title)).getByText(
        t('console.sanctions.dialog.target', { name: 'Maya Khoury' }),
      ),
    ).toBeTruthy();
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(confirmIn(title, 'console.sanctions.confirm.warn'));
    await screen.findByRole('status');
    await waitFor(() => expect(router.state.location.search).toBe(`?user=${USER}`));

    fireEvent.click(radio('console.sanctions.step.suspend_7d'));
    await waitFor(() =>
      expect(button('console.sanctions.button.suspend_7d')).toHaveProperty('disabled', false),
    );
    fireEvent.click(button('console.sanctions.button.suspend_7d'));
    expect(
      within(dialog(t('console.sanctions.button.suspend_7d'))).queryByText(
        t('console.sanctions.impact.reports', { count: 1 }),
      ),
    ).toBeNull();
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    fireEvent.click(radio('console.sanctions.category.other'));
    fireEvent.click(
      confirmIn(t('console.sanctions.button.suspend_7d'), 'console.sanctions.confirm.suspend'),
    );
    await waitFor(() => expect(named('admin_apply_sanction')).toHaveLength(2));
    const [first, second] = named('admin_apply_sanction').map(
      (c) => c.args as Record<string, unknown>,
    );
    expect(first?.['p_report_ids']).toEqual([REPORT]);
    expect(second?.['p_report_ids']).toEqual([]);
    expect(second?.['p_client_request_id']).not.toBe(first?.['p_client_request_id']);
  });

  it('sends one request however fast Confirm is pressed twice', async () => {
    const { named } = setup({ ...base, admin_apply_sanction: () => ok(applied()) }, memberPath);
    await openStep('console.sanctions.button.warn');
    fireEvent.change(reasonBox(), { target: { value: REASON } });
    const confirm = confirmIn(t('console.sanctions.button.warn'), 'console.sanctions.confirm.warn');
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByRole('status');
    expect(named('admin_apply_sanction')).toHaveLength(1);
  });

  it('drops the reports when another member is chosen', async () => {
    const { router } = setup(base, memberPath);
    await screen.findByText('Maya Khoury');
    fireEvent.click(button('console.sanctions.member.change'));
    expect(router.state.location.search).toBe('');
  });
});
