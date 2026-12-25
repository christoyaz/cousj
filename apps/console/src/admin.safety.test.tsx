// Two staff actions in a row, a lost answer and history during a decision (design 06 §5.5, §8.4).
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { consoleI18n } from './i18n';
import { createQueryClient } from './api/query-client';
import {
  fakeClient,
  ok,
  refused,
  renderPage,
  staffWhoami,
  type Answer,
  type Call,
} from './pages/reports/testing';
import { StaffPage } from './pages/staff/StaffPage';
import { UserDetailPage } from './pages/users/UserDetailPage';
import { ContestDetailPage } from './pages/contests/ContestDetailPage';
import { SanctionsPage } from './pages/sanctions/SanctionsPage';
import { MemberPanel } from './pages/sanctions/MemberPanel';

const t = (key: string, o?: Record<string, unknown>) => consoleI18n.t(key, o);
const AT = '2026-12-17T08:00:00+00:00';
const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b2';
const REPORT = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const REASON = 'Confirmed by two separate reports.';
// The answer of a request that never came back; the server may have done the work.
const LOST: Answer = {
  data: null,
  error: { code: '', message: 'TypeError: Failed to fetch', details: null, hint: null },
  status: 0,
};

type Reply = (call: Call, nth: number) => Answer | Promise<Answer>;
function server(replies: Record<string, Reply>, roles = ['admin']) {
  const count: Record<string, number> = {};
  const fake = fakeClient(((call: Call) => {
    if (call.name === 'admin_whoami') return ok(staffWhoami(roles));
    if (call.name === 'admin_entity_audit') return ok([]);
    const reply = replies[call.name];
    if (reply === undefined) throw new Error(`unexpected call ${call.name}`);
    count[call.name] = (count[call.name] ?? 0) + 1;
    return reply(call, count[call.name] ?? 0);
  }) as (call: Call) => Answer);
  return { ...fake, sent: (name: string) => fake.calls.filter((c) => c.name === name) };
}
const pickCategory = () =>
  fireEvent.click(screen.getByRole('radio', { name: t('console.sanctions.category.harassment') }));

function gate() {
  let open: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => (open = resolve));
  return { wait, open: () => open() };
}
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 60));
  });
const box = () => screen.getByRole('textbox', { name: t('console.reason.label') });
const inDialog = () => within(screen.getByRole('dialog'));
const say = (text = REASON) => fireEvent.change(box(), { target: { value: text } });
const press = (name: string) => fireEvent.click(inDialog().getByRole('button', { name }));

const member = (id: string, name: string, over = {}) => ({
  user_id: id,
  display_name: name,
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
  trips_cancelled: 0,
  bookings_cancelled: 0,
  passengers_affected: 0,
  series_affected: 0,
  held_amount_returned_minor: 0,
  suggested: 'warn',
};
const applied = (action: string) => ({
  action_id: REPORT,
  action,
  ends_at: null,
  status: 'active',
  trips_cancelled: 0,
  bookings_cancelled: 0,
  reports_actioned: 0,
});

afterEach(cleanup);

describe('a second decision made while the page re-reads after the first', () => {
  const row = (id: string, name: string) => ({
    user_id: id,
    display_name: name,
    account_status: 'active',
    last_sign_in_at: AT,
    mfa_enrolled: true,
    roles: [{ role: 'moderator', granted_at: AT, granted_by: null }],
  });
  const revoke = (name: string) =>
    t('console.staff.revoke.title', { role: t('console.staff.role.moderator'), name });
  async function twoRevokes(waitForRead: boolean) {
    const g = gate();
    const s = server({
      admin_list_staff: async (_c, nth) => {
        if (nth === 2) await g.wait;
        return ok([row(A, 'Rita Nader'), row(B, 'Omar Haddad')]);
      },
      admin_revoke_role: () => ok({ user_id: A, role: 'moderator' }),
    });
    renderPage(s.client, [{ path: '/', element: <StaffPage /> }], '/', createQueryClient());
    fireEvent.click(await screen.findByRole('button', { name: revoke('Rita Nader') }));
    say();
    press(t('console.staff.revoke.confirm'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    if (waitForRead) {
      g.open();
      await settle();
    }
    fireEvent.click(screen.getByRole('button', { name: revoke('Omar Haddad') }));
    say();
    g.open();
    await settle();
    // The button is on, the first call and its re-read are long over: Confirm must send, however often it is pressed.
    const confirm = inDialog().getByRole<HTMLButtonElement>('button', {
      name: t('console.staff.revoke.confirm'),
    });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await settle();
    if (screen.queryByRole('dialog') !== null) {
      press(t('console.staff.revoke.confirm'));
      await settle();
    }
    return s.sent('admin_revoke_role').length;
  }
  it('staff: the second revoke is sent', async () => expect(await twoRevokes(false)).toBe(2));
  it('control: the second revoke is sent when the re-read had finished', async () =>
    expect(await twoRevokes(true)).toBe(2));

  it('a second revoke confirmed while the page still reads the list is sent', async () => {
    const g = gate();
    const s = server({
      admin_list_staff: async (_c, nth) => {
        if (nth === 2) await g.wait;
        return ok([row(A, 'Rita Nader'), row(B, 'Omar Haddad')]);
      },
      admin_revoke_role: () => ok({ user_id: A, role: 'moderator' }),
    });
    renderPage(s.client, [{ path: '/', element: <StaffPage /> }], '/', createQueryClient());
    for (const name of ['Rita Nader', 'Omar Haddad']) {
      fireEvent.click(await screen.findByRole('button', { name: revoke(name) }));
      say();
      press(t('console.staff.revoke.confirm'));
      await settle();
    }
    expect(s.sent('admin_revoke_role')).toHaveLength(2);
    g.open();
  });
  async function warnThen(open: string, confirm: string, word?: string) {
    const g = gate();
    const s = server({
      admin_get_user: async (_c, nth) => {
        if (nth === 2) await g.wait;
        return ok(member(A, 'Maya Khoury'));
      },
      admin_preview_sanction: () => ok(preview),
      admin_apply_sanction: () => ok(applied('warn')),
    });
    renderPage(
      s.client,
      [{ path: '/users/:id', element: <UserDetailPage /> }],
      `/users/${A}`,
      createQueryClient(),
    );
    const warn = await screen.findByRole('button', { name: t('console.sanctions.button.warn') });
    await waitFor(() => expect((warn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(warn);
    say();
    press(t('console.sanctions.confirm.warn'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: open }));
    say();
    if (word) {
      fireEvent.change(
        screen.getByRole('textbox', { name: t('console.reason.typeToConfirm', { word }) }),
        { target: { value: word } },
      );
      // A ban names the category the member is shown (S0-82).
      pickCategory();
    }
    g.open();
    await settle();
    press(confirm);
    await settle();
    return s.sent('admin_apply_sanction').length;
  }
  it('member page: a step after the first one is sent', async () =>
    expect(
      await warnThen(t('console.sanctions.button.warn'), t('console.sanctions.confirm.warn')),
    ).toBe(2));
  it('control: the ban has its own guard', async () =>
    expect(
      await warnThen(t('console.sanctions.ban.button'), t('console.sanctions.ban.confirm'), 'BAN'),
    ).toBe(2));
});

describe('a re-read that fails after a lost answer is said', () => {
  const CONTEST = {
    id: REPORT,
    subject: 'passenger_no_show',
    status: 'open',
    decision: null,
    decision_detail: {},
    opened_at: AT,
    window_ends_at: AT,
    opened_role: 'passenger',
    reason_code: 'i_was_there',
    note: null,
    resolved_at: null,
    resolved_by: null,
    resolution_reason: null,
    contester: { id: A, display_name: 'Maya Khoury' },
    other_party: { id: B, display_name: 'Omar Haddad' },
    contester_history: null,
    other_party_history: null,
    trip: {
      id: A,
      direction: 'to_campus',
      status: 'completed',
      departure_at: AT,
      latest_arrival_at: null,
      campus_code: 'MSH',
    },
    booking: {
      id: B,
      status: 'disputed',
      window_start_at: AT,
      window_end_at: AT,
      confirmed_at: AT,
    },
    reliability_event: {
      kind: 'no_show',
      role: 'passenger',
      status: 'disputed',
      created_at: AT,
      contest_until: AT,
    },
    pending_marks: [{ event_id: 41, role: 'passenger' }],
    at_pickup_before_absent: true,
    timeline: [],
    related: [],
  };
  it('contest: the failure shows above the contest', async () => {
    const s = server(
      {
        admin_get_dispute: (_c, nth) => (nth === 1 ? ok(CONTEST) : LOST),
        admin_resolve_dispute: () => LOST,
      },
      ['moderator'],
    );
    renderPage(
      s.client,
      [{ path: '/contests/:id', element: <ContestDetailPage /> }],
      `/contests/${REPORT}`,
      createQueryClient(),
    );
    fireEvent.click(
      await screen.findByRole('radio', { name: t('console.contests.decision.uphold') }),
    );
    const button = t('console.contests.decide.button.chosen', {
      decision: t('console.contests.decision.uphold'),
    });
    fireEvent.click(screen.getByRole('button', { name: button }));
    say();
    press(button);
    await settle();
    press(t('console.reason.cancel'));
    await settle();
    // The read is tried again once before it counts as failed.
    expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: button })).toBeTruthy();
  });

  it('sanctions: the failure shows above the member', async () => {
    const s = server({
      admin_get_user: (_c, nth) => (nth === 1 ? ok(member(A, 'Maya Khoury')) : LOST),
      admin_preview_sanction: () => ok(preview),
      admin_apply_sanction: () => LOST,
    });
    const panel = (
      <MemberPanel userId={A} reportIds={[]} onChange={() => {}} onApplied={() => {}} />
    );
    renderPage(s.client, [{ path: '/', element: panel }], '/', createQueryClient());
    const warn = await screen.findByRole('button', { name: t('console.sanctions.button.warn') });
    await waitFor(() => expect((warn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(warn);
    say();
    press(t('console.sanctions.confirm.warn'));
    await settle();
    press(t('console.reason.cancel'));
    await settle();
    expect(s.sent('admin_get_user')).toHaveLength(2);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Maya Khoury' })).toBeTruthy();
  });
});

describe('a step confirmed after an earlier one, while the member is read again', () => {
  async function twice(first: 'ban' | 'lift', readFails: boolean) {
    const g = gate();
    const suspended = { account_status: 'suspended', active_action_id: REPORT };
    const s = server({
      admin_get_user: async (_c, nth) => {
        if (nth === 1) return ok(member(A, 'Maya Khoury', first === 'lift' ? suspended : {}));
        await g.wait;
        return readFails ? LOST : ok(member(A, 'Maya Khoury', first === 'lift' ? suspended : {}));
      },
      admin_preview_sanction: () => ok(preview),
      admin_apply_sanction: () => ok(applied('ban')),
      admin_lift_sanction: () =>
        ok({
          action_id: REPORT,
          lifts_action_id: REPORT,
          status: 'active',
          suspended_until: null,
        }),
    });
    renderPage(
      s.client,
      [{ path: '/users/:id', element: <UserDetailPage /> }],
      `/users/${A}`,
      createQueryClient(),
    );
    const confirmBan = () => {
      fireEvent.click(screen.getByRole('button', { name: t('console.sanctions.ban.button') }));
      say();
      fireEvent.change(
        screen.getByRole('textbox', {
          name: t('console.reason.typeToConfirm', { word: 'BAN' }),
        }),
        { target: { value: 'BAN' } },
      );
      pickCategory();
    };
    await screen.findByRole('button', { name: t('console.sanctions.ban.button') });
    if (first === 'ban') {
      confirmBan();
      press(t('console.sanctions.ban.confirm'));
    } else {
      fireEvent.click(screen.getByRole('button', { name: t('console.sanctions.lift.button') }));
      say();
      press(t('console.sanctions.lift.confirm'));
    }
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    confirmBan();
    g.open();
    await settle();
    press(t('console.sanctions.ban.confirm'));
    await settle();
    return s.sent('admin_apply_sanction').length;
  }
  it('ban after a ban, the re-read failed: Confirm sends', async () =>
    expect(await twice('ban', true)).toBe(2));
  it('ban after a lift: Confirm sends', async () => expect(await twice('lift', false)).toBe(1));
});

describe('a contest decision whose answer was lost', () => {
  it('contest: after Cancel the contest is read again', async () => {
    const CONTEST = {
      id: REPORT,
      subject: 'passenger_no_show',
      status: 'open',
      decision: null,
      decision_detail: {},
      opened_at: AT,
      window_ends_at: AT,
      opened_role: 'passenger',
      reason_code: 'i_was_there',
      note: null,
      resolved_at: null,
      resolved_by: null,
      resolution_reason: null,
      contester: { id: A, display_name: 'Maya Khoury' },
      other_party: { id: B, display_name: 'Omar Haddad' },
      contester_history: null,
      other_party_history: null,
      trip: {
        id: A,
        direction: 'to_campus',
        status: 'completed',
        departure_at: AT,
        latest_arrival_at: null,
        campus_code: 'MSH',
      },
      booking: {
        id: B,
        status: 'disputed',
        window_start_at: AT,
        window_end_at: AT,
        confirmed_at: AT,
      },
      reliability_event: {
        kind: 'no_show',
        role: 'passenger',
        status: 'disputed',
        created_at: AT,
        contest_until: AT,
      },
      pending_marks: [{ event_id: 41, role: 'passenger' }],
      at_pickup_before_absent: true,
      timeline: [],
      related: [],
    };
    const s = server({ admin_get_dispute: () => ok(CONTEST), admin_resolve_dispute: () => LOST }, [
      'moderator',
    ]);
    renderPage(
      s.client,
      [{ path: '/contests/:id', element: <ContestDetailPage /> }],
      `/contests/${REPORT}`,
      createQueryClient(),
    );
    fireEvent.click(
      await screen.findByRole('radio', { name: t('console.contests.decision.uphold') }),
    );
    const button = t('console.contests.decide.button.chosen', {
      decision: t('console.contests.decision.uphold'),
    });
    fireEvent.click(screen.getByRole('button', { name: button }));
    say();
    press(button);
    await settle();
    expect(s.sent('admin_resolve_dispute')).toHaveLength(1);
    press(t('console.reason.cancel'));
    await settle();
    expect(s.sent('admin_get_dispute').length).toBeGreaterThan(1);
  });
  it('contest: a refused retry after a lost answer still owes the read', async () => {
    const CONTEST = {
      id: REPORT,
      subject: 'passenger_no_show',
      status: 'open',
      decision: null,
      decision_detail: {},
      opened_at: AT,
      window_ends_at: AT,
      opened_role: 'passenger',
      reason_code: 'i_was_there',
      note: null,
      resolved_at: null,
      resolved_by: null,
      resolution_reason: null,
      contester: { id: A, display_name: 'Maya Khoury' },
      other_party: { id: B, display_name: 'Omar Haddad' },
      contester_history: null,
      other_party_history: null,
      trip: {
        id: A,
        direction: 'to_campus',
        status: 'completed',
        departure_at: AT,
        latest_arrival_at: null,
        campus_code: 'MSH',
      },
      booking: {
        id: B,
        status: 'disputed',
        window_start_at: AT,
        window_end_at: AT,
        confirmed_at: AT,
      },
      reliability_event: {
        kind: 'no_show',
        role: 'passenger',
        status: 'disputed',
        created_at: AT,
        contest_until: AT,
      },
      pending_marks: [{ event_id: 41, role: 'passenger' }],
      at_pickup_before_absent: true,
      timeline: [],
      related: [],
    };
    const s = server(
      {
        admin_get_dispute: () => ok(CONTEST),
        admin_resolve_dispute: (_c, nth) => (nth === 1 ? LOST : refused('rate_limited', 429)),
      },
      ['moderator'],
    );
    renderPage(
      s.client,
      [{ path: '/contests/:id', element: <ContestDetailPage /> }],
      `/contests/${REPORT}`,
      createQueryClient(),
    );
    fireEvent.click(
      await screen.findByRole('radio', { name: t('console.contests.decision.uphold') }),
    );
    const button = t('console.contests.decide.button.chosen', {
      decision: t('console.contests.decision.uphold'),
    });
    fireEvent.click(screen.getByRole('button', { name: button }));
    say();
    press(button);
    await settle();
    press(button);
    await settle();
    expect(s.sent('admin_resolve_dispute')).toHaveLength(2);
    press(t('console.reason.cancel'));
    await settle();
    expect(s.sent('admin_get_dispute').length).toBeGreaterThan(1);
  });
});

describe('history while a decision is on its way', () => {
  it('the answer for one member does not take the page away from the next one', async () => {
    const g = gate();
    const s = server({
      admin_get_user: (call) =>
        ok(
          (call.args as { p_user_id: string }).p_user_id === A
            ? member(A, 'Maya Khoury')
            : member(B, 'Karim Saad'),
        ),
      admin_preview_sanction: () => ok(preview),
      admin_apply_sanction: async () => {
        await g.wait;
        return ok(applied('warn'));
      },
    });
    const router = renderPage(
      s.client,
      [{ path: '/sanctions', element: <SanctionsPage /> }],
      `/sanctions?user=${A}&report=${REPORT}`,
      createQueryClient(),
    );
    const warn = await screen.findByRole('button', { name: t('console.sanctions.button.warn') });
    await waitFor(() => expect((warn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(warn);
    say();
    press(t('console.sanctions.confirm.warn'));
    await act(async () => {
      await router.navigate(`/sanctions?user=${B}`);
    });
    await screen.findByRole('heading', { level: 2, name: 'Karim Saad' });
    g.open();
    await settle();
    expect(router.state.location.search).toBe(`?user=${B}`);
    expect(screen.getByRole('heading', { level: 2, name: 'Karim Saad' })).toBeTruthy();
  });
});

describe('history, another page', () => {
  it('the answer does not write the member id into the address of the page opened since', async () => {
    const g = gate();
    const s = server({
      admin_get_user: () => ok(member(A, 'Maya Khoury')),
      admin_preview_sanction: () => ok(preview),
      admin_apply_sanction: async () => {
        await g.wait;
        return ok(applied('warn'));
      },
    });
    const router = renderPage(
      s.client,
      [
        { path: '/sanctions', element: <SanctionsPage /> },
        { path: '/login', element: <p /> },
      ],
      `/sanctions?user=${A}&report=${REPORT}`,
      createQueryClient(),
    );
    const warn = await screen.findByRole('button', { name: t('console.sanctions.button.warn') });
    await waitFor(() => expect((warn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(warn);
    say();
    press(t('console.sanctions.confirm.warn'));
    // What the session timers do at the idle limit.
    await act(async () => {
      await router.navigate('/login?reason=idle', { replace: true });
    });
    g.open();
    await settle();
    expect(router.state.location.pathname + router.state.location.search).toBe(
      '/login?reason=idle',
    );
  });
});
