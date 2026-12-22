// The contests queue (design 06 §9.4, C04): filters subject, status (open by default) and decision; columns age,
// subject, contester and other party, trip date, status with the overdue badge; a row opens /contests/:id. Queried
// by role and name (09 §4.10). The server's answers are faked at the client; the typed call is tested in
// @cousj/api-client.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConsoleClient } from '../../api/client';
import { ConsoleClientProvider } from '../../api/client-context';
import { consoleI18n } from '../../i18n';
import { ContestsPage } from './ContestsPage';

const t = consoleI18n.t.bind(consoleI18n);
const AT = new Date(Date.now() - 3 * 3_600_000).toISOString().replace('Z', '+00:00');
const DETAIL = 'The contest page';
const TRIP = '2026-12-17T06:30:00+00:00';

function row(n: number, extra: Record<string, unknown> = {}) {
  return {
    id: `00000000-0000-4000-8000-00000000000${String(n)}`,
    subject: 'passenger_no_show',
    status: 'open',
    decision: null,
    opened_at: AT,
    window_ends_at: AT,
    overdue: false,
    opened_role: 'passenger',
    reason_code: 'i_was_there',
    contester: { id: '00000000-0000-4000-8000-0000000000a1', display_name: 'Maya Khoury' },
    other_party: { id: '00000000-0000-4000-8000-0000000000b1', display_name: 'Karim Haddad' },
    trip_id: '00000000-0000-4000-8000-0000000000c1',
    trip_date: TRIP,
    ...extra,
  };
}

type Answer = { data: unknown; error: unknown; status: number };

function setup(answers: (args: Record<string, unknown>) => Answer) {
  const calls: Record<string, unknown>[] = [];
  const client = {
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: () => {
        calls.push({ name, ...args });
        return Promise.resolve(answers(args));
      },
    }),
  } as unknown as ConsoleClient;
  const router = createMemoryRouter(
    [
      { path: '/contests', element: <ContestsPage /> },
      { path: '/contests/:id', element: <p>{DETAIL}</p> },
    ],
    { initialEntries: ['/contests'] },
  );
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queries}>
      <I18nextProvider i18n={consoleI18n}>
        <ConsoleClientProvider client={client}>
          <RouterProvider router={router} />
        </ConsoleClientProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { calls, router };
}

const ok = (rows: unknown[], next: unknown = null): Answer => ({
  data: { rows, next_cursor: next },
  error: null,
  status: 200,
});

afterEach(cleanup);

function rowAt(rows: HTMLElement[], index: number): HTMLElement {
  const found = rows[index];
  if (found === undefined) throw new Error(`no row ${String(index)}`);
  return found;
}

describe('ContestsPage', () => {
  it('asks for the open queue first and lists each contest with its two parties and a link', async () => {
    const { calls } = setup(() => ok([row(1)]));
    const link = await screen.findByRole('link', {
      name: t('console.contests.subject.passenger_no_show'),
    });
    expect(link.getAttribute('href')).toBe('/contests/00000000-0000-4000-8000-000000000001');
    expect(screen.getByText('Maya Khoury')).toBeTruthy();
    expect(screen.getByText('Karim Haddad')).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 1, name: t('console.contests.title') }),
    ).toBeTruthy();
    expect(calls).toEqual([
      { name: 'admin_list_disputes', p_filter: { status: 'open' }, p_limit: 25 },
    ]);
  });

  it('says a late-arrival contest has no other party, and a deleted one as such for any other subject', async () => {
    setup(() =>
      ok([
        row(1, { subject: 'late_arrival', other_party: null }),
        row(2, { subject: 'passenger_no_show', other_party: null }),
      ]),
    );
    await screen.findAllByRole('link');
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(within(rowAt(rows, 0)).getByText(t('console.contests.noOtherParty'))).toBeTruthy();
    expect(within(rowAt(rows, 0)).queryByText(t('console.member.deleted'))).toBeNull();
    expect(within(rowAt(rows, 1)).getByText(t('console.member.deleted'))).toBeTruthy();
  });

  it('shows the overdue badge only on an overdue contest, and a deleted member as such', async () => {
    setup(() =>
      ok([row(1, { overdue: true, contester: null }), row(2, { subject: 'conflicting_no_show' })]),
    );
    await screen.findAllByRole('link');
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(within(rowAt(rows, 0)).getByText(t('console.contests.overdue'))).toBeTruthy();
    expect(within(rowAt(rows, 0)).getByText(t('console.member.deleted'))).toBeTruthy();
    expect(within(rowAt(rows, 1)).queryByText(t('console.contests.overdue'))).toBeNull();
    expect(
      within(rowAt(rows, 1)).getByRole('link', {
        name: t('console.contests.subject.conflicting_no_show'),
      }),
    ).toBeTruthy();
  });

  it('shows a decided contest with its decision and a value it has no label for as the generic one', async () => {
    setup(() =>
      ok([
        row(1, { status: 'decided', decision: 'void' }),
        row(2, { subject: 'payment', status: 'archived' }),
      ]),
    );
    await screen.findAllByRole('link');
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(within(rowAt(rows, 0)).getByText(t('console.contests.decision.void'))).toBeTruthy();
    expect(within(rowAt(rows, 0)).getByText(t('console.contests.status.decided'))).toBeTruthy();
    expect(
      within(rowAt(rows, 1)).getByRole('link', { name: t('console.contests.subject.payment') }),
    ).toBeTruthy();
    expect(within(rowAt(rows, 1)).getByText(t('console.contests.status.unknown'))).toBeTruthy();
  });

  it("offers the subjects the server's enum has, late_arrival included (B38c)", async () => {
    setup(() => ok([]));
    const select = await screen.findByLabelText(t('console.contests.filter.subject'));
    const values = within(select)
      .getAllByRole('option')
      .map((o) => o.getAttribute('value'));
    expect(values).toEqual([
      'all',
      'passenger_no_show',
      'driver_no_show',
      'conflicting_no_show',
      'interrupted_trip',
      'late_arrival',
    ]);
  });

  it('asks again with the chosen filters, every status as a JSON null', async () => {
    const { calls } = setup(() => ok([row(1)]));
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText(t('console.contests.filter.status')), {
      target: { value: 'all' },
    });
    await waitFor(() => expect(calls.at(-1)?.['p_filter']).toEqual({ status: null }));
    fireEvent.change(screen.getByLabelText(t('console.contests.filter.subject')), {
      target: { value: 'conflicting_no_show' },
    });
    fireEvent.change(screen.getByLabelText(t('console.contests.filter.decision')), {
      target: { value: 'both_void' },
    });
    await waitFor(() =>
      expect(calls.at(-1)?.['p_filter']).toEqual({
        status: null,
        subject: 'conflicting_no_show',
        decision: 'both_void',
      }),
    );
  });

  it('goes to the next page with the server cursor and says when nothing matches', async () => {
    const cursor = { opened_at: AT, id: '00000000-0000-4000-8000-000000000001' };
    const { calls } = setup((args) =>
      args['p_cursor'] === undefined ? ok([row(1)], cursor) : ok([]),
    );
    await screen.findByRole('table');
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: t('console.table.next') }).hasAttribute('disabled'),
      ).toBe(false);
    });
    fireEvent.click(screen.getByRole('button', { name: t('console.table.next') }));
    expect(await screen.findByText(t('console.contests.empty'))).toBeTruthy();
    expect(calls.at(-1)).toMatchObject({ p_cursor: cursor });
  });

  it('shows the list error with Retry when the server refuses', async () => {
    const refused: Answer = {
      data: null,
      error: { code: 'PT403', message: 'forbidden', details: null, hint: 'errors.forbidden' },
      status: 403,
    };
    const fn = vi.fn(() => refused);
    setup(fn);
    expect(await screen.findByText(t('console.table.error'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('console.table.retry') })).toBeTruthy();
  });
});
