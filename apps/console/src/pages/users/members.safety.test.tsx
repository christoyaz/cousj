// What the members and sanctions pages show after a write, a failed read or a failed search: a recorded step is
// never replaced by an error page, a refused or unanswered one reads the member again, nothing stale is shown
// afterwards, Search works again after a failure, its outcome is announced, and a ban is never confirmed without
// its consequences (design 06 §8.2 to §8.4, §9.3, §9.5).
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createQueryClient } from '../../api/query-client';
import { consoleI18n } from '../../i18n';
import { ReportDetailPage } from '../reports/ReportDetailPage';
import {
  asStaff,
  fakeClient,
  ok,
  refused,
  renderPage,
  type Answer,
  type Call,
} from '../reports/testing';
import { StaffPage } from '../staff/StaffPage';
import { MemberSearch } from '../sanctions/MemberSearch';
import { UserDetailPage } from './UserDetailPage';
import { UsersPage } from './UsersPage';

const t = (key: string, options?: Record<string, unknown>) => consoleI18n.t(key, options);
const RID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const ACTION = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const AT = '2026-12-17T08:00:00+00:00';
const UID = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const MAYA = { user_id: UID, display_name: 'Maya Khoury' };
const OMAR = { user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', display_name: 'Omar Haddad' };
const REASON = 'Asked a rider for cash twice.';

const report = (status: string) => ({
  id: RID,
  target_kind: 'member',
  category: 'harassment',
  source: 'chat',
  status,
  escalated: status === 'escalated',
  created_at: AT,
  target: MAYA,
  reporter: OMAR,
  assigned_to: null,
  note: 'Please look.',
  resolution_reason: null,
  updated_at: AT,
  closed_at: status === 'dismissed' || status === 'actioned' ? AT : null,
  has_conversation: false,
  evidence: null,
  target_history: {
    account_status: 'active',
    reports_received_12m: 0,
    blocking_cancellations: 0,
    sanctions: [],
  },
  related: [],
});
const user = (over: Record<string, unknown> = {}) => ({
  ...MAYA,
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
  staff_roles: [] as string[],
  ...over,
});
const preview = {
  trips_cancelled: 0,
  bookings_cancelled: 0,
  passengers_affected: 0,
  series_affected: 0,
  held_amount_returned_minor: 0,
  suggested: 'warn',
};
const applied = (action = 'warn', status = 'active') => ({
  action_id: ACTION,
  action,
  ends_at: null,
  status,
  trips_cancelled: 0,
  bookings_cancelled: 0,
  reports_actioned: 1,
});
type Answers = Record<string, (call: Call) => Answer>;
function start(
  answers: Answers,
  path: string,
  roles = ['moderator'],
  queries = createQueryClient(),
) {
  const { client, calls } = fakeClient(
    asStaff(roles, (call) => {
      const a = answers[call.name];
      if (a === undefined) throw new Error(`unexpected call ${call.name}`);
      return a(call);
    }),
  );
  const router = renderPage(
    client,
    [
      { path: '/reports/:id', element: <ReportDetailPage /> },
      { path: '/users', element: <UsersPage /> },
      { path: '/users/:id', element: <UserDetailPage /> },
      { path: '/staff', element: <StaffPage /> },
      { path: '/find', element: <MemberSearch onChoose={() => undefined} /> },
    ],
    path,
    queries,
  );
  return { router, named: (n: string) => calls.filter((c) => c.name === n) };
}
/** A suspension and a ban need their category; a warning's dialog has none. */
function pickCategory(dialog: HTMLElement) {
  const radio = within(dialog).queryByRole('radio', {
    name: t('console.sanctions.category.harassment'),
  });
  if (radio !== null) fireEvent.click(radio);
}
async function decide(button: string, confirm: string) {
  const b = await screen.findByRole('button', { name: button });
  await waitFor(() => expect(b).toHaveProperty('disabled', false));
  b.focus();
  fireEvent.click(b);
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox', { name: t('console.reason.label') }), {
    target: { value: REASON },
  });
  pickCategory(dialog);
  fireEvent.click(within(dialog).getByRole('button', { name: confirm }));
}
const search = (text: string) => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Member' }), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
};
const NO_ANSWER: Answer = {
  data: null,
  error: { message: 'TypeError: Failed to fetch' },
  status: 0,
};
const close = () =>
  fireEvent.click(screen.getByRole('button', { name: t('console.reason.cancel') }));
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
afterEach(cleanup);

const base: Answers = {
  admin_get_user: () => ok(user()),
  admin_preview_sanction: () => ok(preview),
  admin_entity_audit: () => ok([]),
};

describe('a step recorded, then a re-read that fails', () => {
  it('still says the warning was recorded', async () => {
    let done = false;
    const { named } = start(
      {
        ...base,
        admin_get_user: () => (done ? NO_ANSWER : ok(user())), // the connection drops after the write
        admin_apply_sanction: () => {
          done = true;
          return ok(applied());
        },
      },
      `/users/${UID}`,
    );
    await decide(t('console.sanctions.button.warn'), t('console.sanctions.confirm.warn'));
    await waitFor(() => expect(named('admin_get_user').length).toBeGreaterThan(1));
    await settle();
    expect(screen.queryByText(t('console.sanctions.done.warn'))).not.toBeNull();
    expect(screen.getByRole('alert').textContent).toBe(t('errors.network'));
  });
});

describe('Search pressed again after a failed search', () => {
  it.each(['/users', '/find'])('asks the server again (%s)', async (path) => {
    let n = 0;
    const { named } = start(
      {
        admin_search_users: () =>
          n++ === 0 ? refused('rate_limited', 429) : ok({ rows: [], more_results: false }),
      },
      path,
    );
    search('Maya');
    await screen.findByRole('alert');
    search('Maya');
    await settle();
    expect(named('admin_search_users')).toHaveLength(2);
  });
});

describe('searching again after a suspension', () => {
  it('shows the account as suspended, not the state from before', async () => {
    let status = 'active';
    const { router } = start(
      {
        ...base,
        admin_search_users: () =>
          ok({
            rows: [{ ...MAYA, account_status: status, staff_roles: [], member_since: '2026-09' }],
            more_results: false,
          }),
        admin_get_user: () =>
          ok(
            user({ account_status: status, active_action_id: status === 'active' ? null : ACTION }),
          ),
        admin_apply_sanction: () => {
          status = 'suspended';
          return ok(applied('suspend_7d', 'suspended'));
        },
      },
      '/users',
    );
    search('Maya');
    fireEvent.click(await screen.findByRole('link', { name: 'Maya Khoury' }));
    fireEvent.click(
      await screen.findByRole('radio', { name: t('console.sanctions.step.suspend_7d') }),
    );
    await decide(t('console.sanctions.button.suspend_7d'), t('console.sanctions.confirm.suspend'));
    await screen.findByText(t('console.sanctions.done.suspend'));
    await act(() => router.navigate('/users'));
    search('Maya');
    const list = await screen.findByRole('list', { name: 'Search results' });
    await settle();
    expect(within(list).getByRole('listitem').textContent).toContain('Suspended');
  });
});

describe('a step refused or left unanswered reads the page again', () => {
  it('reads the report again, so its state and buttons follow', async () => {
    let status = 'in_review';
    const { named } = start(
      {
        ...base,
        admin_get_report: () => ok(report(status)),
        admin_apply_sanction: () => {
          status = 'dismissed';
          return refused('invalid_state', 409);
        },
      },
      `/reports/${RID}`,
    );
    await decide(t('console.sanctions.button.warn'), t('console.sanctions.confirm.warn'));
    await screen.findByRole('alert');
    await settle();
    expect(screen.queryByRole('dialog')).not.toBeNull();
    expect(named('admin_get_report')).toHaveLength(1);
    close();
    await settle();
    expect(named('admin_get_report')).toHaveLength(2);
  });
  it('reads the member again when another moderator already lifted the suspension (member page)', async () => {
    let status = 'suspended';
    const { named } = start(
      {
        ...base,
        admin_get_user: () =>
          ok(
            user({ account_status: status, active_action_id: status === 'active' ? null : ACTION }),
          ),
        admin_lift_sanction: () => {
          status = 'active';
          return refused('invalid_state', 409);
        },
      },
      `/users/${UID}`,
    );
    await decide(t('console.sanctions.lift.button'), t('console.sanctions.lift.confirm'));
    await screen.findByRole('alert');
    close();
    await settle();
    expect(named('admin_get_user')).toHaveLength(2);
  });
  it('reads the member again when the answer to a suspension never came (it may have been recorded)', async () => {
    let status = 'active';
    const { named } = start(
      {
        ...base,
        admin_get_user: () =>
          ok(
            user({ account_status: status, active_action_id: status === 'active' ? null : ACTION }),
          ),
        admin_apply_sanction: () => {
          status = 'suspended';
          return NO_ANSWER;
        }, // committed, the answer is lost
      },
      `/users/${UID}`,
    );
    fireEvent.click(
      await screen.findByRole('radio', { name: t('console.sanctions.step.suspend_7d') }),
    );
    await decide(t('console.sanctions.button.suspend_7d'), t('console.sanctions.confirm.suspend'));
    await screen.findByRole('alert');
    close();
    await settle();
    expect(named('admin_get_user')).toHaveLength(2);
  });
});

describe('the member page after a role was revoked on the Staff page', () => {
  it('shows the roles as they are now', async () => {
    let roles = ['moderator'];
    const { router } = start(
      {
        ...base,
        admin_get_user: () => ok(user({ staff_roles: roles })),
        admin_list_staff: () =>
          ok(
            roles.length === 0
              ? []
              : [
                  {
                    ...MAYA,
                    account_status: 'active',
                    last_sign_in_at: AT,
                    mfa_enrolled: true,
                    roles: [{ role: 'moderator', granted_at: AT, granted_by: null }],
                  },
                ],
          ),
        admin_revoke_role: () => {
          roles = [];
          return ok({ user_id: UID, role: 'moderator' });
        },
      },
      `/users/${UID}`,
      ['admin'],
    );
    await screen.findByText('Moderator');
    await act(() => router.navigate('/staff'));
    await decide(
      t('console.staff.revoke.title', { role: 'Moderator', name: 'Maya Khoury' }),
      t('console.staff.revoke.confirm'),
    );
    await screen.findByText(
      t('console.staff.revoke.done', { name: 'Maya Khoury', role: 'Moderator' }),
    );
    await act(() => router.navigate(`/users/${UID}`));
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    await settle();
    expect(screen.queryByText('Moderator')).toBeNull();
  });
});

describe('a search outcome is announced', () => {
  it.each(['/users', '/find'])(
    'has a live region that says nothing was found (%s)',
    async (path) => {
      start({ admin_search_users: () => ok({ rows: [], more_results: false }) }, path);
      search('Zzz');
      const none = await screen.findByText(
        t(`console.${path === '/users' ? 'users' : 'sanctions'}.search.none`),
      );
      expect(none.closest('[role="status"],[aria-live]')).not.toBeNull();
    },
  );
});

describe('a ban whose consequences could not be read', () => {
  it('cannot be confirmed blind', async () => {
    start(
      {
        ...base,
        admin_preview_sanction: (c) =>
          JSON.stringify(c.args).includes('"ban"') ? NO_ANSWER : ok(preview),
      },
      `/users/${UID}`,
      ['admin'],
    );
    fireEvent.click(await screen.findByRole('button', { name: t('console.sanctions.ban.button') }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('alert');
    fireEvent.change(within(dialog).getByRole('textbox', { name: t('console.reason.label') }), {
      target: { value: REASON },
    });
    fireEvent.change(
      within(dialog).getByRole('textbox', {
        name: t('console.reason.typeToConfirm', { word: 'BAN' }),
      }),
      { target: { value: 'BAN' } },
    );
    expect(
      within(dialog).getByRole('button', { name: t('console.sanctions.ban.confirm') }),
    ).toHaveProperty('disabled', true);
  });
});

/** Opens the ban dialog on the member page and writes a reason and the typed word; returns its Confirm button. */
async function writeBan() {
  fireEvent.click(await screen.findByRole('button', { name: t('console.sanctions.ban.button') }));
  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByText(t('console.sanctions.impact.trips', { count: 0 }));
  fireEvent.change(within(dialog).getByRole('textbox', { name: t('console.reason.label') }), {
    target: { value: REASON },
  });
  fireEvent.change(
    within(dialog).getByRole('textbox', {
      name: t('console.reason.typeToConfirm', { word: 'BAN' }),
    }),
    { target: { value: 'BAN' } },
  );
  pickCategory(dialog);
  return () => within(dialog).getByRole('button', { name: t('console.sanctions.ban.confirm') });
}

describe('a ban that is refused or never answered', () => {
  it('keeps its dialog and its message, and reads the member only once it is closed', async () => {
    let status = 'active';
    const { named } = start(
      {
        ...base,
        admin_get_user: () => ok(user({ account_status: status })),
        admin_apply_sanction: () => {
          status = 'banned';
          return refused('invalid_state', 409);
        },
      },
      `/users/${UID}`,
      ['admin'],
    );
    const confirm = await writeBan();
    fireEvent.click(confirm());
    await screen.findByRole('alert');
    await settle();
    expect(screen.queryByRole('dialog')).not.toBeNull();
    expect(screen.getByRole('alert').textContent).toBe(t('errors.invalid_state'));
    close();
    await settle();
    expect(named('admin_get_user')).toHaveLength(2);
  });

  it('can be retried with the same request id, though the connection is still down', async () => {
    let down = false;
    const { named } = start(
      {
        ...base,
        admin_preview_sanction: () => (down ? NO_ANSWER : ok(preview)),
        admin_apply_sanction: () => {
          down = true;
          return NO_ANSWER;
        },
      },
      `/users/${UID}`,
      ['admin'],
    );
    const confirm = await writeBan();
    fireEvent.click(confirm());
    await screen.findByRole('alert');
    await settle();
    fireEvent.click(confirm());
    await settle();
    const ids = named('admin_apply_sanction').map(
      (c) => (c.args as Record<string, unknown>)['p_client_request_id'],
    );
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });
});

describe('a revoke with a member search on screen', () => {
  it('sends no search of its own: the server counts and audits each one', async () => {
    const { named } = start(
      {
        admin_list_staff: () =>
          ok([
            {
              ...MAYA,
              account_status: 'active',
              last_sign_in_at: AT,
              mfa_enrolled: true,
              roles: [{ role: 'moderator', granted_at: AT, granted_by: null }],
            },
          ]),
        admin_search_users: () => ok({ rows: [], more_results: false }),
        admin_revoke_role: () => ok({ user_id: UID, role: 'moderator' }),
      },
      '/staff',
      ['admin'],
    );
    await screen.findByRole('button', {
      name: t('console.staff.revoke.title', { role: 'Moderator', name: 'Maya Khoury' }),
    });
    search('Omar');
    await settle();
    await decide(
      t('console.staff.revoke.title', { role: 'Moderator', name: 'Maya Khoury' }),
      t('console.staff.revoke.confirm'),
    );
    await screen.findByText(
      t('console.staff.revoke.done', { name: 'Maya Khoury', role: 'Moderator' }),
    );
    await settle();
    expect(named('admin_search_users')).toHaveLength(1);
  });
});

describe('the read owed after a failed step', () => {
  it('is dropped once a retry succeeds, so a later cancel reads nothing', async () => {
    let n = 0;
    const { named } = start(
      {
        ...base,
        admin_apply_sanction: () => (n++ === 0 ? NO_ANSWER : ok(applied())),
      },
      `/users/${UID}`,
    );
    await decide(t('console.sanctions.button.warn'), t('console.sanctions.confirm.warn'));
    await screen.findByRole('alert');
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: t('console.sanctions.confirm.warn'),
      }),
    );
    await screen.findByText(t('console.sanctions.done.warn'));
    await settle();
    const reads = named('admin_get_user').length;
    fireEvent.click(screen.getByRole('button', { name: t('console.sanctions.button.warn') }));
    close();
    await settle();
    expect(named('admin_get_user')).toHaveLength(reads);
  });

  it('is owed when a gateway answers instead of the server', async () => {
    const { named } = start(
      {
        ...base,
        admin_apply_sanction: () => ({
          data: null,
          status: 504,
          error: { code: 'edge_blocked', support_id: null },
        }),
      },
      `/users/${UID}`,
    );
    await decide(t('console.sanctions.button.warn'), t('console.sanctions.confirm.warn'));
    await screen.findByRole('alert');
    close();
    await settle();
    expect(named('admin_get_user')).toHaveLength(2);
  });
});
