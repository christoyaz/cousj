// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeClient, ok, refused, renderPage, type Answer, type Call } from '../reports/testing';
import { StatsPage, periodOf } from './StatsPage';

const CSM = '00000000-0000-4000-8000-0000000000c2';

const row = {
  campus_id: CSM,
  code: 'CSM',
  short_name: 'Sciences',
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
    by_campus: [row],
    ...extra,
  };
}

function setup(answer: (call: Call) => Answer = () => ok(stats())) {
  const fake = fakeClient(answer);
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

describe('StatsPage', () => {
  it('asks for the last 7 Beirut days and shows the numbers in tables', async () => {
    const { calls } = setup();
    const members = await screen.findByRole('table', { name: 'Members' });
    expect(calls[0]).toEqual({
      name: 'admin_stats',
      args: { p_from: '2026-12-18', p_to: '2026-12-24' },
    });
    expect(value(members, 'All members')).toBe('41');
    expect(value(members, 'Active drivers')).toBe('< 5');
    const roles = screen.getByRole('table', { name: 'Members by role' });
    expect(value(roles, 'Studying')).toBe('Hidden (5 or more)');
    expect(value(roles, 'Teaching')).toBe('< 5');
    expect(value(screen.getByRole('table', { name: 'Seats' }), 'Fill rate')).toBe('37%');
    const reports = screen.getByRole('table', { name: 'Reports' });
    expect(value(reports, 'Median time to first action')).toBe('2.5 hours');
    const campuses = screen.getByRole('table', { name: 'By campus' });
    expect(within(campuses).getByRole('row', { name: /^Sciences/ }).textContent).toContain('< 5');
  });

  it('says why a role split, a total or a median is not there', async () => {
    setup(() =>
      ok(
        stats({
          members: { total: null, new: null, active: '<5', active_drivers: 0, by_role: null },
          seats: { offered: '<5', booked: 0, fill_rate: null },
          reports: { opened: 0, closed: 0, median_first_action_h: null },
        }),
      ),
    );
    const members = await screen.findByRole('table', { name: 'Members' });
    expect(value(members, 'All members')).toBe('Not shown');
    expect(screen.queryByRole('table', { name: 'Members by role' })).toBeNull();
    expect(screen.getByText('The split by role is left out: too few members.')).toBeDefined();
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
      'Pick an end date on or after the start date, at most 366 days later.',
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
    expect(await screen.findByRole('alert')).toBeDefined();
  });
});
