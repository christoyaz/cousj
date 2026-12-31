// The console's page of members who search unusually often (08 V-10). Fictitious data.
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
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
import { SearchFlagsPage } from './SearchFlagsPage';

const ID = '00000000-0000-4000-8000-0000000000a1';
const answer = {
  day: '2026-12-31',
  threshold: 150,
  total: 1,
  rows: [{ user_id: ID, display_name: 'Maya Khoury', searches: 412 }],
};

function setup(respond: (call: Call) => Answer = () => ok(answer)) {
  const { client, calls } = fakeClient(asStaff(['moderator'], respond));
  renderPage(client, [{ path: '/search-flags', element: <SearchFlagsPage /> }], '/search-flags');
  return { calls };
}

const reads = (calls: Call[]) => calls.filter((call) => call.name === 'admin_list_search_flags');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  // 22:30 UTC is already the next day in Beirut.
  vi.setSystemTime(new Date('2026-12-30T22:30:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('SearchFlagsPage', () => {
  it('lists each member with the count, links them, and says the read is recorded', async () => {
    const { calls } = setup();
    const table = await screen.findByRole('table', { name: 'Members and their searches' });
    expect(screen.getByRole('heading', { level: 1, name: 'Unusual searching' })).toBeTruthy();
    const link = within(table).getByRole('link', { name: 'Maya Khoury' });
    expect(link.getAttribute('href')).toBe(`/users/${ID}`);
    expect(within(table).getByRole('cell', { name: '412' })).toBeTruthy();
    // The day read is said, so a list left open past midnight is not taken for today's.
    expect(screen.getByText(/more than 150 searches on 31 Dec 2026/)).toBeTruthy();
    expect(screen.getByText(/recorded/)).toBeTruthy();
    expect(reads(calls)).toEqual([{ name: 'admin_list_search_flags', args: {} }]);
  });

  it('does not read again when the window is focused or the network returns', async () => {
    const { calls } = setup();
    await screen.findByRole('table');
    fireEvent(window, new Event('visibilitychange'));
    fireEvent(window, new Event('focus'));
    fireEvent(window, new Event('offline'));
    fireEvent(window, new Event('online'));
    // A read that did start reaches the client only after a moment; checking at once would pass either way.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(reads(calls)).toHaveLength(1);
  });

  it('reads an earlier Beirut day when it is chosen', async () => {
    const { calls } = setup();
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '1' } });
    await screen.findByRole('table');
    expect(reads(calls).at(-1)?.args).toEqual({ p_day: '2026-12-30' });
  });

  it('says so when nobody passed the threshold', async () => {
    setup(() => ok({ ...answer, total: 0, rows: [] }));
    expect(await screen.findByText(/No member passed 150 searches/)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('says when only the first members are shown', async () => {
    setup(() => ok({ ...answer, total: 73 }));
    expect(await screen.findByText('Showing the first 1 of 73 members.')).toBeTruthy();
  });

  it('shows the refusal', async () => {
    setup(() => refused('forbidden', 403));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
