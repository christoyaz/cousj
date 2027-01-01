// C05 Users, detail (design 06 §9.5): the blocks of one member as label and value rows: identity, verified,
// attestations, reports, reliability, blocks and staff roles. One read (it is audited as user.view). The e-mail shows
// only when the server sent it (admin), never a member role, a place or a trip list. Queried by role and name.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it } from 'vitest';
import { ConsoleClientProvider } from '../../api/client-context';
import { consoleI18n } from '../../i18n';
import {
  fakeClient,
  ok,
  refused,
  renderPage,
  staffWhoami,
  type Answer,
  type Call,
} from '../reports/testing';

const t = (key: string, options?: Record<string, unknown>) => consoleI18n.t(key, options);
import { SanctionsPage } from '../sanctions/SanctionsPage';
import { UserDetailPage } from './UserDetailPage';

const ID = '00000000-0000-4000-8000-0000000000a1';
const detail = {
  user_id: ID,
  display_name: 'Maya Khoury',
  faculty: 'Faculty of Engineering',
  account_status: 'suspended',
  suspended_until: '2026-12-25T09:00:00+00:00',
  active_action_id: null,
  member_since: '2026-09-14',
  last_sign_in: '2026-12-17',
  verified: true,
  verified_on: '2026-10-02',
  attestations: {
    age_18_plus: '2026-09-14',
    driving: null,
    charter: { version: 'v1', on: '2026-09-15' },
  },
  reports: { received: 2, filed: 1 },
  reliability: { window_months: 12, no_shows: 1, late_cancellations: 3, late_arrivals: 2 },
  blocks: { system_cancellations: 4 },
  staff_roles: ['moderator'],
};

function setup(answer: (call: Call) => Answer = () => ok(detail), path = `/users/${ID}`) {
  const { client, calls } = fakeClient(answer);
  const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  renderPage(
    client,
    [
      { path: '/users/:id', element: <UserDetailPage /> },
      { path: '/users', element: null },
    ],
    path,
    query,
  );
  return { calls, query };
}

const asRole = (role: 'moderator' | 'admin') => (call: Call) =>
  call.name === 'admin_whoami' ? ok(staffWhoami([role])) : ok(detail);

afterEach(cleanup);

const block = (name: string) => screen.findByRole('region', { name });

describe('UserDetailPage', () => {
  it('keeps the back link, and the focus on it, when the member arrives', async () => {
    setup();
    const back = screen.getByRole('link', { name: 'Back to the member search' });
    back.focus();
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    expect(document.activeElement).toBe(back);
  });

  it('reads the member once, as admin_get_user, and names them', async () => {
    const { calls } = setup();
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Maya Khoury');
    expect(calls.filter((c) => c.name === 'admin_get_user')).toEqual([
      { name: 'admin_get_user', args: { p_user_id: ID } },
    ]);
  });

  it('offers an admin "Manage roles" under the Decide panel, a link to the Staff page', async () => {
    const { calls } = setup(asRole('admin'));
    const link = await screen.findByRole('link', { name: 'Manage roles' });
    expect(link.getAttribute('href')).toBe('/staff');
    expect(calls.filter((c) => c.name === 'admin_get_user')).toHaveLength(1);
  });

  it('offers a moderator no "Manage roles"', async () => {
    const { calls } = setup(asRole('moderator'));
    await block('Identity');
    await waitFor(() => expect(calls.some((c) => c.name === 'admin_whoami')).toBe(true));
    await act(async () => {});
    expect(screen.queryByRole('link', { name: 'Manage roles' })).toBeNull();
  });

  it('offers no "Manage roles" while the caller\'s role cannot be read', async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_whoami' ? refused('forbidden', 403) : ok(detail),
    );
    await block('Identity');
    await waitFor(() => expect(calls.some((c) => c.name === 'admin_whoami')).toBe(true));
    await act(async () => {});
    expect(screen.queryByRole('link', { name: 'Manage roles' })).toBeNull();
  });

  it('shows the identity: faculty, account state with the end of a suspension, since and last sign-in', async () => {
    setup();
    const identity = await block('Identity');
    expect(within(identity).getByText('Faculty of Engineering')).toBeTruthy();
    expect(within(identity).getByText('Suspended')).toBeTruthy();
    expect(within(identity).getByText(/25 Dec 2026/)).toBeTruthy();
    expect(within(identity).getByText('14 Sep 2026')).toBeTruthy();
    expect(within(identity).getByText('17 Dec 2026')).toBeTruthy();
  });

  it('shows the account state as a badge', async () => {
    setup();
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    const identity = screen.getByRole('region', { name: 'Identity' });
    expect(
      within(identity).getByText('Suspended').closest('[data-tone]')?.getAttribute('data-tone'),
    ).toBe('error');
  });

  it('says "Not given" for a missing faculty and "Never" for no sign-in, and shows no e-mail row', async () => {
    setup(() => ok({ ...detail, faculty: null, last_sign_in: null }));
    const identity = await block('Identity');
    expect(within(identity).getByText('Not given')).toBeTruthy();
    expect(within(identity).getByText('Never')).toBeTruthy();
    expect(within(identity).queryByText('E-mail')).toBeNull();
  });

  it('shows the e-mail only when the server sent it', async () => {
    setup(() => ok({ ...detail, email: 'maya@usj.test' }));
    const identity = await block('Identity');
    expect(within(identity).getByText('E-mail')).toBeTruthy();
    expect(within(identity).getByText('maya@usj.test')).toBeTruthy();
  });

  it('shows "Verified since" with the date, or "No completed trip yet"', async () => {
    setup();
    expect(within(await block('Verified')).getByText('Verified since 2 Oct 2026')).toBeTruthy();
    cleanup();
    setup(() => ok({ ...detail, verified: false, verified_on: null }));
    expect(within(await block('Verified')).getByText('No completed trip yet')).toBeTruthy();
  });

  it('shows each attestation with its date or "Not given", and the charter version', async () => {
    setup();
    const attestations = await block('Attestations');
    expect(within(attestations).getByText('14 Sep 2026')).toBeTruthy();
    expect(within(attestations).getByText('Version v1, accepted 15 Sep 2026')).toBeTruthy();
    expect(within(attestations).getByText('Not given')).toBeTruthy();
  });

  it('shows the counts of reports, reliability (with its window) and blocks', async () => {
    setup();
    const reports = await block('Reports');
    expect(within(reports).getByText('Received')).toBeTruthy();
    expect(within(reports).getByText('2')).toBeTruthy();
    const reliability = await block('Reliability');
    expect(within(reliability).getByText('Last 12 months')).toBeTruthy();
    expect(within(reliability).getByText('3')).toBeTruthy();
    expect(within(reliability).getByText('Late arrivals')).toBeTruthy();
    expect(within(reliability).getByText('2')).toBeTruthy();
    expect(within(await block('Blocks')).getByText('4')).toBeTruthy();
  });

  it('shows the ratings only when the server sends them (X4)', async () => {
    setup();
    await block(t('console.users.block.reliability'));
    expect(screen.queryByRole('region', { name: t('console.users.block.ratings') })).toBeNull();
  });

  it('shows the average, the count and the tag counts', async () => {
    const tags = { punctual: 2, safe_driving: 3, friendly: 4, clean_car: 5 };
    setup(() => ok({ ...detail, ratings: { average: 4, count: 6, tags } }));
    const region = await block(t('console.users.block.ratings'));
    const rows = [...region.querySelectorAll('dt')].map((dt) => [
      dt.textContent,
      dt.nextElementSibling?.textContent,
    ]);
    expect(rows).toEqual([
      ['Average', '4.0 out of 5'],
      ['Ratings received', '6'],
      ['Punctual', '2'],
      ['Safe driving', '3'],
      ['Friendly', '4'],
      ['Clean car', '5'],
    ]);
  });

  it('shows no row for a tag nobody gave', async () => {
    setup(() => ok({ ...detail, ratings: { average: 4.5, count: 3, tags: { punctual: 2 } } }));
    const region = await block(t('console.users.block.ratings'));
    expect(within(region).queryByText('Friendly')).toBeNull();
  });

  it('says there is no average yet before the third rating', async () => {
    setup(() => ok({ ...detail, ratings: { average: null, count: 2, tags: {} } }));
    const region = await block(t('console.users.block.ratings'));
    expect(region.textContent).toContain(t('console.users.ratings.noAverage'));
    expect(region.textContent).toContain('2');
  });

  it('shows the car block only when the server sends cars (X1)', async () => {
    setup();
    await block(t('console.users.block.reliability'));
    expect(screen.queryByRole('region', { name: t('console.users.block.vehicle') })).toBeNull();
    cleanup();
    setup(() => ok({ ...detail, vehicles: [] }));
    const region = await block(t('console.users.block.vehicle'));
    expect(region.textContent).toContain(t('console.users.vehicle.none'));
  });

  it('shows each car with its colour and masked plate, and marks the default one', async () => {
    const car = (model: string, colour: string, plate: string, main: boolean) => ({
      make: 'Testmake',
      model,
      year: 2018,
      colour,
      plate_hint: plate,
      default: main,
    });
    const vehicles = [car('First', 'white', '•• 01', true), car('Second', 'blue', '•• 02', false)];
    setup(() => ok({ ...detail, vehicles }));
    const region = await block(t('console.users.block.vehicle'));
    const rows = [...region.querySelectorAll('dt')].map((dt) => [
      dt.textContent,
      dt.nextElementSibling?.textContent,
    ]);
    expect(rows).toEqual([
      ['Car', 'Testmake First, 2018 (default)'],
      ['Colour', 'White'],
      ['Plate', '•• 01'],
      ['Car', 'Testmake Second, 2018'],
      ['Colour', 'Blue'],
      ['Plate', '•• 02'],
    ]);
  });

  it('shows the staff roles, or says there is none', async () => {
    setup();
    expect(within(await block('Staff roles')).getByText('Moderator')).toBeTruthy();
    cleanup();
    setup(() => ok({ ...detail, staff_roles: [] }));
    expect(within(await block('Staff roles')).getByText('No staff role')).toBeTruthy();
  });

  it('links back to the search, and no longer sends the moderator to the sanctions page', async () => {
    setup();
    await screen.findByRole('heading', { level: 1 });
    expect(
      screen.getByRole('link', { name: 'Back to the member search' }).getAttribute('href'),
    ).toBe('/users');
    expect(screen.queryByRole('link', { name: 'Warn, suspend or ban this member' })).toBeNull();
  });

  it('drops the name from the title once a re-read says the member is gone', async () => {
    let gone = false;
    const { query } = setup(() => (gone ? refused('not_found', 404) : ok(detail)));
    await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
    gone = true;
    await act(() => query.invalidateQueries({ queryKey: ['user'] }));
    expect(await screen.findByText('No member has this id.')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('says no member has this id on not_found', async () => {
    setup(() => refused('not_found', 404));
    expect((await screen.findByRole('alert')).textContent).toBe('No member has this id.');
  });

  it('shows the console sentence on another refusal, and no blocks', async () => {
    setup(() => refused('forbidden', 403));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Identity' })).toBeNull();
  });

  it('reads nothing for an address that is not an id', async () => {
    const { calls } = setup(() => ok(detail), '/users/not-an-id');
    expect((await screen.findByRole('alert')).textContent).toBe('No member has this id.');
    expect(calls).toEqual([]);
  });

  it('does not read the member again when the window is focused again, even after a refusal', async () => {
    const { calls } = setup(() => refused('rate_limited', 429));
    await screen.findByRole('alert');
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toHaveLength(1);
  });

  it('does not read the member again on coming back to the same page', async () => {
    const { client, calls } = fakeClient(() => ok(detail));
    const router = renderPage(
      client,
      [
        { path: '/users/:id', element: <UserDetailPage /> },
        { path: '/users', element: null },
      ],
      `/users/${ID}`,
    );
    await screen.findByRole('heading', { level: 1 });
    await act(() => router.navigate('/users'));
    await act(() => router.navigate(`/users/${ID}`));
    await screen.findByRole('heading', { level: 1 });
    expect(calls.filter((c) => c.name === 'admin_get_user')).toHaveLength(1);
  });

  it('does not retry a refused read, with the console\u2019s own query defaults', async () => {
    const { client, calls } = fakeClient(() => refused('forbidden', 403));
    const router = createMemoryRouter([{ path: '/users/:id', element: <UserDetailPage /> }], {
      initialEntries: [`/users/${ID}`],
    });
    const queries = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
    render(
      <QueryClientProvider client={queries}>
        <I18nextProvider i18n={consoleI18n}>
          <ConsoleClientProvider client={client}>
            <RouterProvider router={router} />
          </ConsoleClientProvider>
        </I18nextProvider>
      </QueryClientProvider>,
    );
    await screen.findByRole('alert');
    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(calls).toHaveLength(1);
  });

  describe('the Decide panel', () => {
    const ACTION = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
    const REASON = 'Asked a rider for cash twice.';
    const active = { ...detail, account_status: 'active', suspended_until: null, staff_roles: [] };
    const preview = {
      trips_cancelled: 2,
      bookings_cancelled: 3,
      passengers_affected: 2,
      series_affected: 1,
      held_amount_returned_minor: 0,
      suggested: 'suspend_7d',
    };
    const applied = {
      action_id: ACTION,
      action: 'warn',
      ends_at: null,
      status: 'active',
      trips_cancelled: 0,
      bookings_cancelled: 0,
      reports_actioned: 0,
    };
    const answers =
      (over: Record<string, (call: Call) => Answer> = {}) =>
      (call: Call): Answer => {
        const table: Record<string, (call: Call) => Answer> = {
          admin_get_user: () => ok(active),
          admin_entity_audit: () => ok([]),
          admin_preview_sanction: () => ok(preview),
          ...over,
        };
        const answer = table[call.name];
        if (answer === undefined) throw new Error(`unexpected call ${call.name}`);
        return answer(call);
      };
    const named = (calls: Call[], name: string) => calls.filter((c) => c.name === name);
    const panel = () => screen.findByRole('region', { name: 'Decide' });
    const dialog = (name: string) => screen.getByRole('dialog', { name });
    const reasonBox = () => screen.getByRole('textbox', { name: t('console.reason.label') });

    it('sits beside the blocks and reads the member once: no second user.view read for the panel', async () => {
      const { calls } = setup(answers());
      const decide = await panel();
      expect(
        within(decide).getByRole('radio', { name: t('console.sanctions.step.warn') }),
      ).toBeTruthy();
      await waitFor(() => expect(named(calls, 'admin_preview_sanction')).toHaveLength(1));
      expect(named(calls, 'admin_get_user')).toHaveLength(1);
    });

    it('warns with no report ids, shows what was done, and reads the member again', async () => {
      let reads = 0;
      const { calls } = setup(
        answers({
          admin_get_user: () => ok({ ...active, display_name: `Maya ${String(++reads)}` }),
          admin_apply_sanction: () => ok(applied),
        }),
      );
      await screen.findByRole('heading', { level: 1, name: 'Maya 1' });
      const warn = t('console.sanctions.button.warn');
      await waitFor(() =>
        expect(
          within(screen.getByRole('region', { name: 'Decide' })).getByRole('button', {
            name: warn,
          }),
        ).toHaveProperty('disabled', false),
      );
      fireEvent.click(
        within(screen.getByRole('region', { name: 'Decide' })).getByRole('button', { name: warn }),
      );
      fireEvent.change(reasonBox(), { target: { value: REASON } });
      fireEvent.click(
        within(dialog(warn)).getByRole('button', { name: t('console.sanctions.confirm.warn') }),
      );
      const status = await screen.findByRole('status');
      expect(status.textContent).toContain(t('console.sanctions.done.warn'));
      expect(named(calls, 'admin_apply_sanction')[0]?.args).toMatchObject({
        p_user_id: ID,
        p_action: 'warn',
        p_report_ids: [],
      });
      await screen.findByRole('heading', { level: 1, name: 'Maya 2' });
      expect(named(calls, 'admin_get_user')).toHaveLength(2);
      await waitFor(() => expect(named(calls, 'admin_entity_audit')).toHaveLength(2));
    });

    it('lifts the standing suspension with the action id this read carries', async () => {
      const { calls } = setup(
        answers({
          admin_get_user: () => ok({ ...detail, active_action_id: ACTION, staff_roles: [] }),
          admin_lift_sanction: () =>
            ok({ action_id: ID, lifts_action_id: ACTION, status: 'active', suspended_until: null }),
        }),
      );
      const lift = await screen.findByRole('button', { name: t('console.sanctions.lift.button') });
      fireEvent.click(lift);
      fireEvent.change(reasonBox(), { target: { value: 'Mistaken identity, confirmed.' } });
      fireEvent.click(
        within(dialog(t('console.sanctions.lift.title'))).getByRole('button', {
          name: t('console.sanctions.lift.confirm'),
        }),
      );
      await waitFor(() => expect(named(calls, 'admin_lift_sanction')).toHaveLength(1));
      expect(named(calls, 'admin_lift_sanction')[0]?.args).toMatchObject({
        p_moderation_action_id: ACTION,
        p_reason: 'Mistaken identity, confirmed.',
      });
    });

    it('offers no step for a banned, deleting or deleted account, and reads no preview', async () => {
      for (const status of ['banned', 'deleting', 'deleted']) {
        cleanup();
        const { calls } = setup(
          answers({ admin_get_user: () => ok({ ...active, account_status: status }) }),
        );
        const decide = await panel();
        expect(within(decide).getByText(t('console.sanctions.member.closed'))).toBeTruthy();
        expect(within(decide).queryByRole('radio')).toBeNull();
        expect(named(calls, 'admin_preview_sanction')).toHaveLength(0);
      }
    });

    it('reads the member again on coming back after a step was recorded on the Sanctions page', async () => {
      const { client, calls } = fakeClient(answers({ admin_apply_sanction: () => ok(applied) }));
      const router = renderPage(
        client,
        [
          { path: '/users/:id', element: <UserDetailPage /> },
          { path: '/sanctions', element: <SanctionsPage /> },
        ],
        `/users/${ID}`,
      );
      await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
      await act(() => router.navigate(`/sanctions?user=${ID}`));
      const warn = t('console.sanctions.button.warn');
      await waitFor(() =>
        expect(screen.getByRole('button', { name: warn })).toHaveProperty('disabled', false),
      );
      fireEvent.click(screen.getByRole('button', { name: warn }));
      fireEvent.change(reasonBox(), { target: { value: REASON } });
      fireEvent.click(
        within(dialog(warn)).getByRole('button', { name: t('console.sanctions.confirm.warn') }),
      );
      await screen.findByRole('status');
      const before = named(calls, 'admin_get_user').length;
      await act(() => router.navigate(`/users/${ID}`));
      await screen.findByRole('heading', { level: 1, name: 'Maya Khoury' });
      await waitFor(() => expect(named(calls, 'admin_get_user').length).toBeGreaterThan(before));
    });

    it('shows no panel while the member cannot be read', async () => {
      setup(() => refused('forbidden', 403));
      await screen.findByRole('alert');
      expect(screen.queryByRole('region', { name: 'Decide' })).toBeNull();
    });
  });
});

describe('UserDetailPage audit trail (B20)', () => {
  it("shows the member's own trail", async () => {
    const { calls } = setup((call) =>
      call.name === 'admin_entity_audit'
        ? ok([
            {
              action: 'role.grant',
              at: '2026-12-18T08:00:00+00:00',
              actor: { user_id: ID, display_name: 'Joseph Chahine' },
              diff: {},
              reason: 'Moderation duty for the demo.',
            },
          ])
        : ok(detail),
    );
    const trail = await block('Audit trail');
    expect(await within(trail).findByText('Staff role granted')).toBeTruthy();
    expect(calls.filter((c) => c.name === 'admin_entity_audit')).toEqual([
      { name: 'admin_entity_audit', args: { p_entity: 'user', p_entity_id: ID } },
    ]);
  });
});
