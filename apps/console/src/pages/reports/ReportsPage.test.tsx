// The report queue (design 06 §9.3, C03): the filters, the columns, the paging through DataTable, and what the
// page sends to admin_list_reports. Queried by role and name (09 §4.10).
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeClient, ok, refused, renderPage, type Call } from './testing';
import { ReportsPage } from './ReportsPage';

const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const row = {
  id: ID,
  target_kind: 'member',
  category: 'harassment',
  source: 'chat',
  status: 'escalated',
  escalated: true,
  created_at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
  target: { user_id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f', display_name: 'Maya Khoury' },
  reporter: { user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e', display_name: 'Karim Saad' },
  assigned_to: { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Lina Fares' },
  open_on_target: 2,
};
const routes = [
  { path: '/reports', Component: ReportsPage },
  { path: '/reports/:id', Component: () => null },
];
const listCalls = (calls: Call[]) => calls.filter((call) => call.name === 'admin_list_reports');
const filterOf = (call: Call | undefined) =>
  (call?.args as { p_filter: Record<string, unknown> }).p_filter;

describe('ReportsPage', () => {
  afterEach(cleanup);

  it('lists the queue with its columns and links each report to its page', async () => {
    const { client, calls } = fakeClient(() => ok({ rows: [row], next_cursor: null }));
    renderPage(client, routes, '/reports');
    expect(screen.getByRole('heading', { name: 'Reports' })).toBeTruthy();
    const table = await screen.findByRole('table', { name: 'Reports' });
    await within(table).findByText('Maya Khoury');
    const line = within(table).getAllByRole('row')[1] as HTMLElement;
    expect(
      within(line)
        .getByRole('link', { name: /Harassment/ })
        .getAttribute('href'),
    ).toBe(`/reports/${ID}`);
    for (const text of ['Escalated', 'Chat', 'Maya Khoury', 'Karim Saad', 'Lina Fares', '2']) {
      expect(within(line).getByText(text)).toBeTruthy();
    }
    expect(within(line).getByText(/3 h ago/)).toBeTruthy();
    expect(filterOf(listCalls(calls)[0])).toEqual({
      status: ['open', 'in_review', 'escalated'],
      escalated: 'any',
      assigned: 'any',
    });
  });

  it('sets the filters on a card', () => {
    const { client } = fakeClient(() => ok({ rows: [], next_cursor: null }));
    renderPage(client, routes, '/reports');
    const filters = screen.getByRole('form', { name: 'Report filters' });
    expect(filters.className).toContain('bg-card');
    expect(filters.className).toContain('shadow-card');
  });

  it('keeps the filters in one row from 1280 px, each with a drawn chevron', () => {
    const { client } = fakeClient(() => ok({ rows: [], next_cursor: null }));
    renderPage(client, routes, '/reports');
    const filters = screen.getByRole('form', { name: 'Report filters' });
    expect(filters.className).toContain('xl:grid-cols-');
    const boxes = within(filters).getAllByRole('combobox');
    expect(boxes).toHaveLength(5);
    for (const box of boxes) {
      expect(box.className).toContain('appearance-none');
      expect(box.parentElement?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('names the default status shortly enough for its box in the one row', () => {
    const { client } = fakeClient(() => ok({ rows: [], next_cursor: null }));
    renderPage(client, routes, '/reports');
    const status = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Status' });
    expect(status.options[status.selectedIndex]?.text).toBe('All open');
  });

  it('sets the count of open reports on a member to the right, header and number', async () => {
    const { client } = fakeClient(() => ok({ rows: [row], next_cursor: null }));
    renderPage(client, routes, '/reports');
    const header = screen.getByRole('columnheader', { name: 'Open on this member' });
    expect(header.className).toContain('text-end');
    await screen.findByRole('link', { name: /./ });
    const cells = within(screen.getAllByRole('row')[1] as HTMLElement).getAllByRole('cell');
    expect(cells[5]?.className).toContain('text-end');
  });

  it('shows a charter report with its label and offers charter in the category filter', async () => {
    const { client, calls } = fakeClient(() =>
      ok({ rows: [{ ...row, category: 'charter' }], next_cursor: null }),
    );
    renderPage(client, routes, '/reports');
    const table = await screen.findByRole('table', { name: 'Reports' });
    await within(table).findByText('Charter');
    const filter = screen.getByRole('combobox', { name: 'Category' });
    expect(within(filter).getByRole('option', { name: 'Charter' })).toBeTruthy();
    fireEvent.change(filter, { target: { value: 'charter' } });
    await waitFor(() => {
      expect(filterOf(listCalls(calls).at(-1))).toMatchObject({ category: 'charter' });
    });
  });

  it('sends the chosen filters again and shows the list for them', async () => {
    const { client, calls } = fakeClient(() => ok({ rows: [], next_cursor: null }));
    renderPage(client, routes, '/reports');
    await screen.findByText('No report matches these filters.');
    fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), {
      target: { value: 'spam' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Assigned to' }), {
      target: { value: 'me' },
    });
    await waitFor(() => {
      expect(filterOf(listCalls(calls).at(-1))).toMatchObject({ category: 'spam', assigned: 'me' });
    });
  });

  it('reads the filters from the address, so a link from the Overview opens the right list', async () => {
    const { client, calls } = fakeClient(() => ok({ rows: [], next_cursor: null }));
    renderPage(client, routes, '/reports?status=dismissed&escalated=no&source=trip');
    await screen.findByText('No report matches these filters.');
    expect(filterOf(listCalls(calls)[0])).toEqual({
      status: ['dismissed'],
      escalated: 'no',
      assigned: 'any',
      source: 'trip',
    });
  });

  it('ignores a value in the address that is not a choice of the page', async () => {
    const { client, calls } = fakeClient(() => ok({ rows: [], next_cursor: null }));
    renderPage(client, routes, '/reports?status=bogus&category=%27%3B--&assigned=x');
    await screen.findByText('No report matches these filters.');
    expect(filterOf(listCalls(calls)[0])).toEqual({
      status: ['open', 'in_review', 'escalated'],
      escalated: 'any',
      assigned: 'any',
    });
  });

  it('sends the status, escalation and source choices too, and the same filter with the next page', async () => {
    const { client, calls } = fakeClient((call) => {
      const cursor = (call.args as { p_cursor?: string }).p_cursor;
      return ok({ rows: [row], next_cursor: cursor === undefined ? 'page2=' : null });
    });
    renderPage(client, routes, '/reports');
    await screen.findByText('Maya Khoury');
    fireEvent.change(screen.getByRole('combobox', { name: 'Status' }), {
      target: { value: 'dismissed' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Escalation' }), {
      target: { value: 'yes' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Source' }), {
      target: { value: 'trip' },
    });
    await waitFor(() => {
      expect(filterOf(listCalls(calls).at(-1))).toEqual({
        status: ['dismissed'],
        escalated: 'yes',
        assigned: 'any',
        source: 'trip',
      });
    });
    await screen.findByText('Maya Khoury');
    fireEvent.click(await screen.findByRole('button', { name: 'Next page' }));
    await waitFor(() => {
      expect(listCalls(calls).at(-1)?.args).toMatchObject({
        p_cursor: 'page2=',
        p_filter: { status: ['dismissed'], escalated: 'yes', source: 'trip' },
      });
    });
  });

  it('shows a deleted member as such and no assignee as unassigned', async () => {
    const gone = { ...row, target: null, assigned_to: null };
    const { client } = fakeClient(() => ok({ rows: [gone], next_cursor: null }));
    renderPage(client, routes, '/reports');
    const table = await screen.findByRole('table', { name: 'Reports' });
    expect(await within(table).findByText('Deleted member')).toBeTruthy();
    expect(within(table).getByText('Unassigned')).toBeTruthy();
  });

  it('shows a report the system filed itself as Automatic, not as a deleted member', async () => {
    const own = { ...row, reporter: null, automatic: true };
    const { client } = fakeClient(() => ok({ rows: [own], next_cursor: null }));
    renderPage(client, routes, '/reports');
    const table = await screen.findByRole('table', { name: 'Reports' });
    expect(await within(table).findByText('Automatic')).toBeTruthy();
    expect(within(table).queryByText('Deleted member')).toBeNull();
  });

  it('shows the generic list error with Retry, never the server text', async () => {
    const { client } = fakeClient(() => refused('forbidden', 403));
    renderPage(client, routes, '/reports');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    expect(document.body.textContent).not.toContain('PT403');
  });
});
