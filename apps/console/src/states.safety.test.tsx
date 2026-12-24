// What a console page shows while it reads, and after a read fails (design 06 §8, 07 §5.11): rows already shown stay,
// a failed re-read is said, a search says it runs, a failed first read can be asked again.
import { focusManager } from '@tanstack/react-query';
import { createQueryClient } from './api/query-client';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ComponentType } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  asStaff,
  fakeClient,
  ok,
  refused,
  renderPage,
  type Answer,
  type Call,
} from './pages/reports/testing';
import { CampusesPage } from './pages/campuses/CampusesPage';
import { ReportsPage } from './pages/reports/ReportsPage';
import { SanctionsPage } from './pages/sanctions/SanctionsPage';
import { UserDetailPage } from './pages/users/UserDetailPage';
import { UsersPage } from './pages/users/UsersPage';

const ID = '00000000-0000-4000-8000-0000000000c1';
const AT = '2026-12-17T08:00:00+00:00';
const fail = () => refused('internal', 500);
const hang = () => new Promise<Answer>(() => {}) as unknown as Answer;

function mount(
  Page: ComponentType,
  route: string,
  path: string,
  answer: (c: Call) => Answer,
  roles = ['admin'],
) {
  const { client, calls } = fakeClient(asStaff(roles, answer));
  renderPage(client, [{ path: route, Component: Page }], path);
  return { calls };
}
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)));
const refocus = async () => {
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await new Promise<void>((r) => setTimeout(r, 30));
  });
};

afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
});

const listRow = {
  id: '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e',
  target_kind: 'member',
  category: 'harassment',
  source: 'chat',
  status: 'open',
  escalated: false,
  created_at: AT,
  target: { user_id: ID, display_name: 'Maya Khoury' },
  reporter: { user_id: ID, display_name: 'Karim Saad' },
  assigned_to: null,
  open_on_target: 1,
};
const campus = {
  id: ID,
  code: 'CST',
  name: 'Science Campus',
  short_name: 'CST Mar Roukoz',
  aliases: [],
  address: 'Mar Roukoz',
  location: { type: 'Point', coordinates: [35.56, 33.86] },
  geofence: null,
  geofence_kind: 'fallback',
  active: true,
  sort: 1,
  updated_at: AT,
  trips_next_7d: 0,
  active_series: 0,
  open_pins: 0,
  active_gates: 0,
};
describe('F1 a failed re-read of a queue keeps the rows already shown (07 5.11, 06 8.4)', () => {
  it('Reports queue: rows stay under the error after a failed re-read', async () => {
    let broken = false;
    mount(ReportsPage, '/reports', '/reports', () =>
      broken ? fail() : ok({ rows: [listRow], next_cursor: null }),
    );
    await screen.findByRole('link', { name: 'Harassment' });
    broken = true;
    await refocus();
    await screen.findByRole('alert');
    expect(screen.queryByRole('link', { name: 'Harassment' })).not.toBeNull();
  });
});

describe('F2 a failed re-read is said (07 5.11)', () => {
  const sites: [string, ComponentType, string, string, unknown, () => Promise<unknown>][] = [
    [
      'campus list',
      CampusesPage,
      '/campuses',
      '/campuses',
      [campus],
      () => screen.findByRole('table'),
    ],
  ];
  it.each(sites)('%s', async (_name, Page, route, path, data, shown) => {
    let broken = false;
    const { calls } = mount(Page, route, path, () => (broken ? fail() : ok(data)));
    await shown();
    await settle();
    const before = calls.filter((c) => c.name !== 'admin_whoami').length;
    broken = true;
    await refocus();
    // Control: the page did read again.
    expect(calls.filter((c) => c.name !== 'admin_whoami').length).toBeGreaterThan(before);
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeNull(), { timeout: 500 });
  });
});

describe('F3 a member search says it is running (06 13.2 loading state)', () => {
  it.each([
    ['users', UsersPage, '/users'],
    ['sanctions', SanctionsPage, '/sanctions'],
  ] as [string, ComponentType, string][])(
    '%s: something on screen changes while the search runs',
    async (_n, Page, path) => {
      const { calls } = mount(Page, path, path, hang);
      fireEvent.change(screen.getByRole('textbox', { name: 'Member' }), {
        target: { value: 'Rita' },
      });
      const main = () => document.body.innerHTML.replace(/value="[^"]*"/g, '');
      const before = main();
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
      await settle();
      expect(calls.some((c) => c.name === 'admin_search_users')).toBe(true);
      expect(main()).not.toBe(before);
    },
  );
});

describe('F5 a failed first read offers Retry (07 5.11 transient)', () => {
  it.each([
    ['member detail', UserDetailPage, '/users/:id', `/users/${ID}`],
    ['sanctions member', SanctionsPage, '/sanctions', `/sanctions?user=${ID}`],
  ] as [string, ComponentType, string, string][])('%s', async (_n, Page, route, path) => {
    mount(Page, route.replace(/\?.*$/, ''), path, fail);
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: /retry|try again/i })).not.toBeNull();
  });
  it('sanctions preview: a failed preview can be asked again', async () => {
    mount(SanctionsPage, '/sanctions', `/sanctions?user=${ID}`, (c) =>
      c.name === 'admin_get_user'
        ? ok({
            user_id: ID,
            display_name: 'Maya Khoury',
            account_status: 'active',
            suspended_until: null,
            active_action_id: null,
            staff_roles: [],
            faculty: null,
            member_since: '2026-09-14',
            last_sign_in: null,
            verified: false,
            verified_on: null,
            attestations: { age_18_plus: null, driving: null, charter: null },
            reports: { received: 0, filed: 0 },
            reliability: {
              window_months: 12,
              no_shows: 0,
              late_cancellations: 0,
              late_arrivals: 0,
            },
            blocks: { system_cancellations: 0 },
          })
        : fail(),
    );
    await screen.findByRole('heading', { name: 'Maya Khoury' });
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: /retry|try again/i })).not.toBeNull();
  });
});

describe('F1 rows kept after a passing fault are still dropped on a refusal (06 §6.4)', () => {
  it('Reports queue: refused, then offline: no rows', async () => {
    let answer = (): Answer => ok({ rows: [listRow], next_cursor: null });
    const { client } = fakeClient(asStaff(['admin'], () => answer()));
    const queries = createQueryClient();
    queries.setDefaultOptions({ queries: { retry: false } });
    renderPage(client, [{ path: '/reports', Component: ReportsPage }], '/reports', queries);
    await screen.findByRole('link', { name: 'Harassment' });
    answer = () => refused('forbidden', 403);
    await refocus();
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Harassment' })).toBeNull());
    answer = fail;
    await refocus();
    expect(screen.queryByRole('link', { name: 'Harassment' })).toBeNull();
  });
});

describe('F5 a member that is not found offers no Retry', () => {
  it('sanctions member', async () => {
    mount(SanctionsPage, '/sanctions', `/sanctions?user=${ID}`, () => refused('not_found', 404));
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
  });
});
