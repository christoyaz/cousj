// C02 Overview (design 06 §9.2): the "Needs you" list (one row per non-zero queue item, overdue first, each
// linking to its list with the filter), "Campuses this week" (a campus with 0 stays listed) and the campus
// filter. Queried by role and name (09 §4.10). The server's answers are faked at the client; the typed call is
// tested in @cousj/api-client.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { consoleI18n } from '../../i18n';
import { fakeClient, ok, refused, renderPage, type Answer, type Call } from '../reports/testing';
import { OverviewPage } from './OverviewPage';

const MSL = '00000000-0000-4000-8000-0000000000c1';
const RDM = '00000000-0000-4000-8000-0000000000c2';
const OLDEST = new Date(Date.now() - 5 * 3_600_000).toISOString().replace('Z', '+00:00');

function overview(extra: Record<string, unknown> = {}, reports: Record<string, unknown> = {}) {
  return {
    campus_id: null,
    reports: {
      open_unassigned: 3,
      assigned_to_me: 1,
      escalated: 2,
      queue_total: 6,
      oldest_open_at: OLDEST,
      overdue: 1,
      ...reports,
    },
    contests: { open: 4, overdue: 2 },
    campuses: [
      {
        campus_id: MSL,
        code: 'MSL',
        short_name: 'Mar Mikhael',
        trips_next_7d: 5,
        booked_seats: 9,
        open_pins: 2,
      },
      {
        campus_id: RDM,
        code: 'RDM',
        short_name: 'Rabieh',
        trips_next_7d: 0,
        booked_seats: 0,
        open_pins: 0,
      },
    ],
    ...extra,
  };
}

function setup(answer: (call: Call) => Answer = () => ok(overview())) {
  const { client, calls } = fakeClient(answer);
  const router = renderPage(client, [{ path: '/', element: <OverviewPage /> }], '/');
  return { calls, router };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('OverviewPage: Needs you', () => {
  it('lists each non-zero item, overdue first, then reports, then contests', async () => {
    setup();
    const list = await screen.findByRole('list', { name: 'Needs you' });
    const rows = within(list)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(rows).toEqual([
      '1 report is overdue',
      '2 contests are overdue',
      '3 open reports, no one assigned',
      '1 report assigned to you',
      '2 escalated reports',
      '4 open contests',
    ]);
  });

  it('draws the rows as one card, each with an icon and "Open", the overdue ones in red', async () => {
    setup();
    const list = await screen.findByRole('list', { name: 'Needs you' });
    expect(list.parentElement?.className).toContain('shadow-card');
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(6);
    for (const item of rows) {
      expect(item.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      expect(within(item).getByText('Open').getAttribute('aria-hidden')).toBe('true');
    }
    const link = (name: string) => within(list).getByRole('link', { name }).className;
    expect(link('1 report is overdue')).toContain('text-destructive');
    expect(link('4 open contests')).not.toContain('text-destructive');
    const region = screen.getByRole('region', { name: 'Campuses this week' });
    expect(region.className).toContain('shadow-card');
  });

  it('puts the campus filter on the title’s line', async () => {
    setup();
    const title = await screen.findByRole('heading', { level: 1 });
    expect(title.parentElement?.contains(screen.getByRole('combobox', { name: 'Campus' }))).toBe(
      true,
    );
  });

  it('links each row to its list with the matching filter', async () => {
    setup();
    const link = async (name: string) =>
      (await screen.findByRole('link', { name })).getAttribute('href');
    expect(await link('1 report is overdue')).toBe('/reports?status=open');
    expect(await link('3 open reports, no one assigned')).toBe(
      '/reports?status=open&assigned=unassigned',
    );
    expect(await link('1 report assigned to you')).toBe('/reports?assigned=me');
    expect(await link('2 escalated reports')).toBe('/reports?escalated=yes');
    expect(await link('2 contests are overdue')).toBe('/contests');
    expect(await link('4 open contests')).toBe('/contests');
  });

  it('marks an overdue row in red text and says so in words, not by colour alone', async () => {
    setup();
    const overdue = await screen.findByRole('link', { name: '1 report is overdue' });
    expect(overdue.className).toContain('text-destructive');
    const quiet = screen.getByRole('link', { name: '2 escalated reports' });
    expect(quiet.className).not.toContain('text-destructive');
  });

  it('uses the singular for one and hides the rows that are zero', async () => {
    setup(() =>
      ok({
        ...overview(),
        reports: {
          open_unassigned: 1,
          assigned_to_me: 0,
          escalated: 0,
          queue_total: 1,
          oldest_open_at: OLDEST,
          overdue: 0,
        },
        contests: { open: 1, overdue: 0 },
      }),
    );
    const list = await screen.findByRole('list', { name: 'Needs you' });
    expect(
      within(list)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['1 open report, no one assigned', '1 open contest']);
  });

  it('says how old the oldest report is', async () => {
    setup();
    expect(await screen.findByText(/Oldest report in the queue/)).toBeTruthy();
    expect(screen.getByText('5 h ago')).toBeTruthy();
  });

  it('says nothing needs the staff member when every count is zero', async () => {
    setup(() =>
      ok({
        ...overview(),
        reports: {
          open_unassigned: 0,
          assigned_to_me: 0,
          escalated: 0,
          queue_total: 0,
          oldest_open_at: null,
          overdue: 0,
        },
        contests: { open: 0, overdue: 0 },
      }),
    );
    expect(await screen.findByText('Nothing needs you right now.')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Needs you' })).toBeNull();
    expect(screen.queryByText(/Oldest report/)).toBeNull();
  });
});

describe('OverviewPage: Campuses this week', () => {
  it('lists every campus with its three counts, a campus with 0 included', async () => {
    setup();
    const table = await screen.findByRole('table', { name: /Campuses this week/ });
    const rows = within(table).getAllByRole('row');
    expect(
      rows.map((row) =>
        within(row)
          .queryAllByRole('cell')
          .map((c) => c.textContent),
      ),
    ).toEqual([[], ['Mar Mikhael', '5', '9', '2'], ['Rabieh', '0', '0', '0']]);
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Campus', 'Trips in the next 7 days', 'Booked seats', 'Open passenger pins']);
  });

  it('says so when no campus is open', async () => {
    setup(() => ok(overview({ campuses: [] })));
    expect(await screen.findByText('No campus is open.')).toBeTruthy();
  });
});

describe('OverviewPage: campus filter', () => {
  it('asks for every campus first, then for the one chosen, and keeps every campus in the choice', async () => {
    const { calls } = setup((call) => {
      const args = call.args as { p_campus_id?: string } | undefined;
      return args?.p_campus_id === MSL
        ? ok(overview({ campus_id: MSL, campuses: [overview().campuses[0]] }, { queue_total: 2 }))
        : ok(overview());
    });
    await screen.findByRole('table', { name: /Campuses this week/ });
    const select = screen.getByRole('combobox', { name: 'Campus' });
    expect(calls.map((c) => c.args)).toEqual([{}]);
    fireEvent.change(select, { target: { value: MSL } });
    await waitFor(() => {
      expect(calls.map((c) => c.args)).toContainEqual({ p_campus_id: MSL });
    });
    await waitFor(() => {
      expect(screen.getAllByRole('row')).toHaveLength(2); // the header and the one campus
    });
    const options = within(screen.getByRole('combobox', { name: 'Campus' }))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toEqual(['All campuses', 'Mar Mikhael', 'Rabieh']);
  });
});

describe('OverviewPage: failures and loading', () => {
  it('shows the server sentence when the read is refused', async () => {
    setup(() => refused('mfa_required', 403));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(consoleI18n.t('errors.mfa_required'));
    expect(alert.textContent).not.toBe(consoleI18n.t('errors.unknown', { reference: '' }));
    expect(screen.queryByRole('list', { name: 'Needs you' })).toBeNull();
  });

  it('says it is loading before the first answer', () => {
    setup(() => ok(overview()));
    expect(screen.getByRole('status').textContent).toBe('Loading the overview');
  });

  it('reads again every 60 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { calls } = setup();
    await screen.findByRole('list', { name: 'Needs you' });
    expect(calls).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    await waitFor(() => {
      expect(calls.length).toBeGreaterThanOrEqual(2);
    });
  });
});
