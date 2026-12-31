// C07 Campuses, list view (design 06 §9.7): one row per campus, closed ones included, in the server's order, with its
// code, names, state, the four counts and whether its area is an outline or a fallback circle. Read-only for every
// staff role here; counts only, never a member or a pin (R-8). Queried by role and name (09 §4.10). The server's
// answer is faked at the client; the typed call is tested in @cousj/api-client.
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createRoutes } from '../../router';
import {
  asStaff,
  fakeClient,
  ok,
  refused,
  renderPage,
  type Answer,
  type Call,
} from '../reports/testing';
import { CampusDetailPage } from './CampusDetailPage';
import { CampusesPage } from './CampusesPage';

const AT = '2026-12-17T08:00:00+00:00';

function campus(over: Record<string, unknown>) {
  return {
    id: '00000000-0000-4000-8000-0000000000c1',
    code: 'CST',
    name: 'Science and Technology Campus',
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
    ...over,
  };
}

// The server's order (sort, then code) is not the alphabetical one here, so a client-side sort would show.
const rows = [
  campus({
    geofence: {
      type: 'Polygon',
      coordinates: [
        [
          [35.55, 33.85],
          [35.57, 33.85],
          [35.57, 33.87],
          [35.55, 33.85],
        ],
      ],
    },
    geofence_kind: 'outline',
    trips_next_7d: 12,
    active_series: 3,
    open_pins: 2,
    active_gates: 4,
  }),
  campus({
    id: '00000000-0000-4000-8000-0000000000c2',
    code: 'CFDSS',
    name: 'Law and Social Sciences Campus',
    short_name: 'Huvelin',
    active: false,
    sort: 2,
    trips_next_7d: 0,
  }),
];

function setup(answer: (call: Call) => Answer = () => ok(rows), roles = ['moderator']) {
  const { client, calls } = fakeClient(asStaff(roles, answer));
  renderPage(client, [{ path: '/campuses', element: <CampusesPage /> }], '/campuses');
  return { calls };
}

afterEach(cleanup);

const table = () => screen.findByRole('table', { name: 'Campuses and their counts' });
const rowOf = (grid: HTMLElement, code: string) =>
  within(grid).getByRole('rowheader', { name: code }).closest('tr') as HTMLElement;
/** A row's cells after its row header, as text, in column order. */
const cellsOf = (row: HTMLElement) =>
  within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent);

describe('CampusesPage', () => {
  it('has a level 1 heading and reads admin_list_campuses once', async () => {
    const { calls } = setup();
    await table();
    expect(screen.getByRole('heading', { level: 1, name: 'Campuses' })).toBeTruthy();
    expect(calls.filter((call) => call.name !== 'admin_whoami').map((call) => call.name)).toEqual([
      'admin_list_campuses',
    ]);
  });

  it('names its columns', async () => {
    setup();
    const grid = await table();
    expect(
      within(grid)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual([
      'Campus',
      'Code',
      'Trips in the next 7 days',
      'Active series',
      'Open pins',
      'Open gates',
      'Area',
      'State',
    ]);
  });

  it('keeps the server order, closed campuses included', async () => {
    setup();
    const grid = await table();
    expect(
      within(grid)
        .getAllByRole('rowheader')
        .map((cell) => cell.textContent),
    ).toEqual(['CST', 'CFDSS']);
  });

  it('shows the names, the state, the counts and the kind of area', async () => {
    setup();
    const grid = await table();
    expect(cellsOf(rowOf(grid, 'CST'))).toEqual([
      'CST Mar RoukozScience and Technology Campus',
      '12',
      '3',
      '2',
      '4',
      'Outline',
      'Open',
    ]);
    expect(cellsOf(rowOf(grid, 'CFDSS'))).toEqual([
      'HuvelinLaw and Social Sciences Campus',
      '0',
      '0',
      '0',
      '0',
      'Circle (no outline)',
      'Closed',
    ]);
    // The state is a badge.
    expect(within(rowOf(grid, 'CST')).getByText('Open').closest('[data-tone]')).not.toBeNull();
  });

  it('links each code to its campus page', async () => {
    setup();
    const link = within(await table()).getByRole('link', { name: 'CST' });
    expect(link.getAttribute('href')).toBe('/campuses/00000000-0000-4000-8000-0000000000c1');
  });

  it('offers "Add campus" to an admin only', async () => {
    setup(() => ok(rows), ['admin']);
    const add = await screen.findByRole('link', { name: 'Add campus' });
    expect(add.getAttribute('href')).toBe('/campuses/new');
    cleanup();
    setup();
    await table();
    expect(screen.queryByRole('link', { name: 'Add campus' })).toBeNull();
  });

  it('says so while it loads and when there is no campus', async () => {
    setup(() => ok([]));
    expect(screen.getByRole('status').textContent).toBe('Loading the campuses');
    expect(await screen.findByText('There is no campus.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it("shows the console's sentence for a refusal and no table", async () => {
    setup(() => refused('forbidden', 403));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain("You don't have permission to do this.");
    expect(alert.textContent).not.toContain('PT403');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows a malformed answer as a fault, never a half-drawn table', async () => {
    setup(() => ok([{ code: 'CST' }]));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('is on the console route /campuses', async () => {
    const route = createRoutes('local')[0]?.children?.find((child) => child.path === 'campuses');
    const lazy = route?.lazy;
    expect(typeof lazy).toBe('function');
    if (typeof lazy !== 'function') return;
    expect((await lazy()).Component).toBe(CampusesPage);
  });

  it('has the campus page on /campuses/:id', async () => {
    const route = createRoutes('local')[0]?.children?.find((c) => c.path === 'campuses/:id');
    const lazy = route?.lazy;
    expect(typeof lazy).toBe('function');
    if (typeof lazy !== 'function') return;
    expect((await lazy()).Component).toBe(CampusDetailPage);
  });
});
