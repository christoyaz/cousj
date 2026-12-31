// @vitest-environment jsdom
import { focusManager } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  asStaff,
  fakeClient,
  ok,
  refused,
  renderPage,
  type Answer,
  type Call,
} from '../reports/testing';
import { consoleI18n } from '../../i18n';
import { StatsPage, periodOf } from './StatsPage';

const CSM = '00000000-0000-4000-8000-0000000000c2';

const row = {
  campus_id: CSM,
  code: 'CSM',
  short_name: 'Sciences',
  active: true,
  active_members: 7,
  active_drivers: '<5',
  published: 9,
  completed: 8,
  cancelled_by_driver: 0,
  cancelled_late: 0,
  seats_offered: 30,
  seats_booked: 11,
  requests_created: 6,
  reports_opened: '<5',
};

function stats(extra: Record<string, unknown> = {}) {
  return {
    from: '2026-12-18',
    to: '2026-12-24',
    campus_id: null,
    members: {
      total: 41,
      new: 3,
      active: 7,
      active_drivers: '<5',
      by_role: { student: 'hidden', teacher: '<5', psg: 0, unset: 0 },
    },
    trips: { published: 9, completed: 8, cancelled_by_driver: '<5', cancelled_late: 0 },
    seats: { offered: 30, booked: 11, fill_rate: 37 },
    requests: { created: 6, accepted: 5, declined: 0, expired: 0, withdrawn: 0 },
    reliability: { late_cancel: '<5', no_show: 0, late_arrival: 0 },
    reports: { opened: '<5', closed: 0, median_first_action_h: 2.5 },
    sanctions: { warn: 0, suspend: 0, ban: 0 },
    impact: null,
    by_campus: [row],
    ...extra,
  };
}

function setup(answer: (call: Call) => Answer = () => ok(stats()), on = true) {
  const whoami = asStaff(['moderator'], answer);
  const fake = fakeClient((call) => {
    const reply = whoami(call);
    return call.name === 'admin_whoami'
      ? ok({ ...(reply.data as object), flags: { admin_stats: on } })
      : reply;
  });
  renderPage(fake.client, [{ path: '/stats', element: <StatsPage /> }], '/stats');
  return fake;
}

const value = (table: HTMLElement, name: string) =>
  within(within(table).getByRole('row', { name: new RegExp(`^${name}`) })).getByRole('cell')
    .textContent;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  // 23:30 UTC on the 23rd is already the 24th in Beirut.
  vi.setSystemTime(new Date('2026-12-23T23:30:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('periodOf', () => {
  it('counts whole Beirut days, today included', () => {
    expect(periodOf('week', '2026-12-24')).toEqual({ from: '2026-12-18', to: '2026-12-24' });
    expect(periodOf('month', '2026-12-24')).toEqual({ from: '2026-11-25', to: '2026-12-24' });
  });

  it('starts the academic year on 1 September', () => {
    expect(periodOf('year', '2026-12-24')).toEqual({ from: '2026-09-01', to: '2026-12-24' });
    expect(periodOf('year', '2027-08-31')).toEqual({ from: '2026-09-01', to: '2027-08-31' });
    expect(periodOf('year', '2027-09-01')).toEqual({ from: '2027-09-01', to: '2027-09-01' });
  });
});

const CLOSED = '00000000-0000-4000-8000-0000000000c3';
const closedRow = {
  ...row,
  campus_id: CLOSED,
  code: 'OLD',
  short_name: 'Old Campus',
  active: false,
};

/** An answer like the server's: the period and campus asked for, so the page cannot show one for another. */
function byCall({ args }: Call): Answer {
  const { p_from, p_to, p_campus_id } = args as {
    p_from: string;
    p_to: string;
    p_campus_id?: string;
  };
  const count = p_campus_id === CLOSED ? 11 : p_campus_id === CSM ? 22 : 500;
  // The closed campus has trips in periods that begin before 18 December only.
  const open = p_from < '2026-12-18' ? [row, closedRow] : [row];
  return ok(
    stats({
      from: p_from,
      to: p_to,
      campus_id: p_campus_id ?? null,
      trips: { published: count, completed: 0, cancelled_by_driver: 0, cancelled_late: 0 },
      by_campus:
        p_campus_id === undefined ? open : open.filter((item) => item.campus_id === p_campus_id),
    }),
  );
}

const published = () => value(screen.getByRole('table', { name: 'Trips' }), 'Published');
const pick = (name: string, to: string) =>
  fireEvent.change(screen.getByRole('combobox', { name }), { target: { value: to } });

describe('StatsPage', () => {
  it('says it is off and asks for nothing while its flag is off', async () => {
    const { calls } = setup(undefined, false);
    expect(await screen.findByText('The Stats page is switched off.')).toBeDefined();
    expect(calls.map((call) => call.name)).toEqual(['admin_whoami']);
  });

  it('shows the answer of the campus picked, and keeps a closed one in the filter', async () => {
    setup(byCall);
    await screen.findByRole('table', { name: 'Trips' });
    expect(published()).toBe('500');
    pick('Period', 'month');
    await screen.findByRole('option', { name: 'Old Campus (closed)' });
    pick('Campus', CLOSED);
    await vi.waitFor(() => {
      expect(published()).toBe('11');
    });
    pick('Period', 'week');
    await vi.waitFor(() => {
      expect(screen.getByText('From 18 Dec 2026 to 24 Dec 2026')).toBeDefined();
    });
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Campus' }).value).toBe(CLOSED);
    pick('Campus', CSM);
    await vi.waitFor(() => {
      expect(published()).toBe('22');
    });
    // A filtered answer lists one campus; the filter still offers the others.
    pick('Period', 'month');
    await screen.findByRole('option', { name: 'Old Campus (closed)' });
    await vi.waitFor(() => {
      expect(published()).toBe('22');
    });
    pick('Campus', '');
    await vi.waitFor(() => {
      expect(published()).toBe('500');
    });
  });

  it('says so when a later read fails, beside the numbers it still has', async () => {
    let reads = 0;
    setup(() => (++reads === 1 ? ok(stats()) : refused('forbidden', 403)));
    await screen.findByRole('table', { name: 'By campus' });
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    expect(await screen.findByRole('alert')).toBeDefined();
    expect(screen.getByRole('table', { name: 'By campus' })).toBeDefined();
    focusManager.setFocused(undefined);
  });

  it('shows USJ impact as published, rounded as the app rounds it, apart from the filters', async () => {
    const totals = {
      rides: 42,
      on_board_m: 1_234_600,
      co2_g: 96_049,
      litres_ml: 40_900,
      money_minor: 3849,
    };
    setup(() => ok(stats({ impact: { since: '2026-09-01', through: '2026-12-27', totals } })));
    const block = await screen.findByRole('region', { name: /Impact USJ/ });
    expect(block.textContent).toContain('since 1 Sep 2026');
    expect(block.textContent).toContain('Published up to 27 Dec 2026');
    const table = within(block).getByRole('table');
    expect(value(table, 'Rides shared')).toBe('42');
    expect(value(table, 'Distance shared')).toBe('about 1,235 km');
    expect(value(table, 'CO₂ saved, estimate')).toBe('about 96.0 kg');
    expect(value(table, 'Money saved')).toBe('about US$38');
    expect(within(block).getByText('How is this calculated?')).toBeDefined();
  });

  it('says impact figures are not available yet, never zero', async () => {
    setup(() => ok(stats({ impact: { since: '2026-09-01', through: null, totals: null } })));
    const block = await screen.findByRole('region', { name: /Impact USJ/ });
    const table = within(block).getByRole('table');
    for (const name of ['Rides shared', 'Distance shared', 'CO₂ saved, estimate', 'Money saved'])
      expect(value(table, name)).toBe('Not available yet');
    expect(block.textContent).not.toContain('Published up to');
  });

  it('has no impact block while pricing is off', async () => {
    setup(() => ok(stats({ impact: null })));
    await screen.findByRole('table', { name: 'By campus' });
    expect(screen.queryByRole('region', { name: /Impact USJ/ })).toBeNull();
  });

  it('marks a closed campus in the table', async () => {
    setup(() => ok(stats({ by_campus: [row, closedRow] })));
    const campuses = await screen.findByRole('table', { name: 'By campus' });
    expect(within(campuses).getByRole('row', { name: /^Old Campus \(closed\)/ })).toBeDefined();
  });

  it('reads again when either end date changes, and refuses reversed dates', async () => {
    const { calls } = setup(byCall);
    await screen.findByRole('table', { name: 'Trips' });
    pick('Period', 'custom');
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-20' } });
    await screen.findByText('From 18 Dec 2026 to 20 Dec 2026');
    expect(calls.at(-1)?.args).toEqual({ p_from: '2026-12-18', p_to: '2026-12-20' });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-21' } });
    expect(screen.getByRole('alert')).toBeDefined();
    expect(
      calls
        .filter((call) => call.name === 'admin_stats')
        .map((call) => (call.args as { p_from: string }).p_from),
    ).not.toContain('2026-12-21');
  });

  it('shows the dates the answer covers, not the ones asked for', async () => {
    setup(() => ok(stats({ from: '2026-10-01', to: '2026-10-02' })));
    expect(await screen.findByText('From 1 Oct 2026 to 2 Oct 2026')).toBeDefined();
  });

  it('says a median of no first action is none for every campus, and kept back for one', async () => {
    const reports = { opened: 3, closed: 0, median_first_action_h: null };
    setup(({ args }) => {
      const campus = (args as { p_campus_id?: string }).p_campus_id ?? null;
      return ok(stats({ campus_id: campus, reports }));
    });
    const median = () => value(screen.getByRole('table', { name: 'Reports' }), 'Median time');
    await screen.findByRole('table', { name: 'Reports' });
    expect(median()).toBe('None in the period');
    pick('Campus', CSM);
    await vi.waitFor(() => {
      expect(median()).toBe('Not shown');
    });
  });

  it('moves on to the new day when the tab comes back', async () => {
    const { calls } = setup();
    await screen.findByRole('table', { name: 'Members' });
    vi.setSystemTime(new Date('2026-12-27T08:00:00Z'));
    fireEvent.focus(window);
    await vi.waitFor(() => {
      expect(calls.at(-1)?.args).toEqual({ p_from: '2026-12-21', p_to: '2026-12-27' });
    });
  });

  it('puts every figure of a campus under its own column', async () => {
    setup();
    const campuses = await screen.findByRole('table', { name: 'By campus' });
    const [head, body] = within(campuses).getAllByRole('row');
    const columns = within(head as HTMLElement)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    const values = [...(body as HTMLElement).children].map((cell) => cell.textContent);
    expect(Object.fromEntries(columns.map((name, i) => [name, values[i]]))).toEqual({
      Campus: 'Sciences',
      'Active members': '7',
      'Active drivers': '< 5',
      'Trips published': '9',
      'Trips completed': '8',
      'Cancelled by the driver': '0',
      'Cancelled late': '0',
      'Seats offered': '30',
      'Seats booked': '11',
      'Seat requests': '6',
      'Reports opened': '< 5',
    });
  });

  it('takes 366 days with both included, and not one more', async () => {
    const { calls } = setup();
    await screen.findByRole('table', { name: 'Members' });
    pick('Period', 'custom');
    const from = screen.getByLabelText('From');
    // 2025-12-24 to 2026-12-24 is 366 days with both ends.
    fireEvent.change(from, { target: { value: '2025-12-24' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(from, { target: { value: '2025-12-23' } });
    expect(screen.getByRole('alert')).toBeDefined();
    expect(from.getAttribute('aria-invalid')).toBe('true');
    expect(
      calls
        .filter((call) => call.name === 'admin_stats')
        .map((call) => (call.args as { p_from: string }).p_from),
    ).not.toContain('2025-12-23');
  });

  it('says there is nothing, rather than that it is kept back', async () => {
    setup(() =>
      ok(
        stats({
          seats: { offered: 0, booked: 0, fill_rate: null },
          reports: { opened: 0, closed: 0, median_first_action_h: null },
        }),
      ),
    );
    const seats = await screen.findByRole('table', { name: 'Seats' });
    expect(value(seats, 'Fill rate')).toBe('None in the period');
    expect(value(screen.getByRole('table', { name: 'Reports' }), 'Median time')).toBe(
      'None in the period',
    );
  });

  it('sets every table and the impact figures on cards (look B)', async () => {
    const totals = { rides: 1, on_board_m: 1000, co2_g: 100, litres_ml: 100, money_minor: 100 };
    setup(() => ok(stats({ impact: { since: '2026-09-01', through: '2026-12-27', totals } })));
    await screen.findByRole('table', { name: 'Members' });
    for (const table of screen.getAllByRole('table')) {
      expect(table.closest('.shadow-card')).not.toBeNull();
    }
    const impact = await screen.findByRole('heading', { name: /Impact USJ/ });
    expect(impact.closest('.shadow-card')).not.toBeNull();
  });

  it('asks for the last 7 Beirut days and shows the numbers in tables', async () => {
    const { calls } = setup();
    const members = await screen.findByRole('table', { name: 'Members' });
    expect(calls.find((call) => call.name === 'admin_stats')).toEqual({
      name: 'admin_stats',
      args: { p_from: '2026-12-18', p_to: '2026-12-24' },
    });
    expect(value(members, 'All members')).toBe('41');
    expect(value(members, 'Active drivers')).toBe('< 5');
    const roles = screen.getByRole('table', { name: 'Members by role today' });
    expect(value(roles, 'Studying')).toBe('Hidden');
    expect(value(roles, 'Teaching')).toBe('< 5');
    expect(value(screen.getByRole('table', { name: 'Seats' }), 'Fill rate')).toBe('37%');
    const reports = screen.getByRole('table', { name: 'Reports' });
    expect(value(reports, 'Median time to first action')).toBe('2.5 hours');
    const campuses = screen.getByRole('table', { name: 'By campus' });
    expect(within(campuses).getByRole('row', { name: /^Sciences/ }).textContent).toContain('< 5');
  });

  it('does not call a median none when the reports themselves are kept back', async () => {
    const reportsKept = { opened: 'hidden', closed: 'hidden', median_first_action_h: null };
    setup(() => ok(stats({ reports: reportsKept })));
    const reports = await screen.findByRole('table', { name: 'Reports' });
    expect(value(reports, 'Median time')).toBe('Not shown');
  });

  it('says why a role split, a total or a median is not there', async () => {
    setup(() =>
      ok(
        stats({
          members: { total: null, new: null, active: '<5', active_drivers: 0, by_role: null },
          seats: { offered: '<5', booked: 0, fill_rate: null },
          reports: { opened: '<5', closed: 0, median_first_action_h: null },
        }),
      ),
    );
    const members = await screen.findByRole('table', { name: 'Members' });
    expect(value(members, 'All members')).toBe('Not shown');
    expect(screen.queryByRole('table', { name: 'Members by role today' })).toBeNull();
    expect(
      screen.getByText('The split by role is not shown here, so that no one can be singled out.'),
    ).toBeDefined();
    expect(value(screen.getByRole('table', { name: 'Seats' }), 'Fill rate')).toBe('Not shown');
  });

  it('reads again for the campus picked and for another period', async () => {
    const { calls } = setup();
    await screen.findByRole('table', { name: 'Members' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Campus' }), { target: { value: CSM } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Period' }), {
      target: { value: 'month' },
    });
    await screen.findByRole('table', { name: 'Members' });
    expect(calls.at(-1)?.args).toEqual({
      p_from: '2026-11-25',
      p_to: '2026-12-24',
      p_campus_id: CSM,
    });
  });

  it('takes two dates, and does not ask for a period the server refuses', async () => {
    const { calls } = setup();
    await screen.findByRole('table', { name: 'Members' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Period' }), {
      target: { value: 'custom' },
    });
    const from = screen.getByLabelText('From');
    const before = calls.length;
    fireEvent.change(from, { target: { value: '2025-01-01' } });
    expect(screen.getByRole('alert').textContent).toBe(
      'Pick an end date on or after the start date, 366 days at most with both included.',
    );
    expect(screen.queryByRole('table', { name: 'Members' })).toBeNull();
    expect(
      calls
        .slice(before)
        .every((call) => (call.args as { p_from: string }).p_from !== '2025-01-01'),
    ).toBe(true);
  });

  it('shows the server refusal', async () => {
    setup(() => refused('forbidden', 403));
    expect((await screen.findByRole('alert')).textContent).toContain(
      consoleI18n.t('errors.forbidden'),
    );
  });
});
