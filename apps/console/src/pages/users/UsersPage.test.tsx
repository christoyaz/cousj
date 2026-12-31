// C05 Users, search (design 06 §9.5): by name (three characters or more, refused on the page first) or by a whole
// e-mail address; each hit links to the member's page with the account state, the staff roles and the month and year
// the member joined. The query stays out of the address (R-5). Queried by role and name (09 §4.10).
import { focusManager } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeClient, ok, refused, renderPage, type Answer, type Call } from '../reports/testing';
import { UsersPage } from './UsersPage';

const ID = '00000000-0000-4000-8000-0000000000a1';
const found = {
  rows: [
    {
      user_id: ID,
      display_name: 'Rita Nader',
      account_status: 'suspended',
      staff_roles: ['moderator', 'admin'],
      member_since: '2026-09',
    },
    {
      user_id: '00000000-0000-4000-8000-0000000000b2',
      display_name: 'Rita Khoury',
      account_status: 'active',
      staff_roles: [],
      member_since: '2025-01',
    },
  ],
  more_results: false,
};

function setup(answer: (call: Call) => Answer = () => ok(found)) {
  const { client, calls } = fakeClient(answer);
  const router = renderPage(
    client,
    [
      { path: '/users', element: <UsersPage /> },
      { path: '/users/:id', element: null },
    ],
    '/users',
  );
  return { calls, router };
}

afterEach(cleanup);

function search(text: string) {
  fireEvent.change(screen.getByRole('textbox', { name: 'Member' }), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
}

describe('UsersPage', () => {
  it('reads nothing until a search is sent, then shows each hit with its state, roles and month', async () => {
    const { calls } = setup();
    expect(calls).toEqual([]);
    search('Rita');
    const list = await screen.findByRole('list', { name: 'Search results' });
    expect(calls).toEqual([
      { name: 'admin_search_users', args: { p_mode: 'name', p_query: 'Rita' } },
    ]);
    const [rita, other] = within(list).getAllByRole('listitem');
    expect(within(rita as HTMLElement).getByRole('link', { name: 'Rita Nader' })).toBeTruthy();
    expect(within(rita as HTMLElement).getByText('Suspended')).toBeTruthy();
    expect(within(rita as HTMLElement).getByText('Moderator, Admin')).toBeTruthy();
    expect(within(rita as HTMLElement).getByText('Member since September 2026')).toBeTruthy();
    expect(within(other as HTMLElement).queryByText(/Moderator|Admin/)).toBeNull();
    expect(within(other as HTMLElement).getByText('Member since January 2025')).toBeTruthy();
  });

  it('draws each hit as a row with initials and the account state as a badge', async () => {
    setup();
    search('Rita');
    const list = await screen.findByRole('list', { name: 'Search results' });
    const [rita, other] = within(list).getAllByRole('listitem');
    expect(
      within(rita as HTMLElement)
        .getByText('RN')
        .getAttribute('aria-hidden'),
    ).toBe('true');
    const badge = (row: HTMLElement | undefined, state: string) =>
      within(row as HTMLElement)
        .getByText(state)
        .closest('[data-tone]')
        ?.getAttribute('data-tone');
    expect(badge(rita, 'Suspended')).toBe('error');
    expect(badge(other, 'Active')).toBe('neutral');
  });

  it('PT-XSS-01: a name carrying markup is shown as text, never as markup', async () => {
    const name = '<img src=x onerror=alert(1)>';
    setup(() => ok({ rows: [{ ...found.rows[0], display_name: name }], more_results: false }));
    search('Rita');
    const list = await screen.findByRole('list', { name: 'Search results' });
    expect(within(list).getByRole('link', { name })).toBeTruthy();
    expect(list.querySelector('img')).toBeNull();
  });

  it('opens the member page from a hit, and keeps the query out of the address', async () => {
    const { router } = setup();
    search('Rita');
    expect(router.state.location.search).toBe('');
    fireEvent.click(await screen.findByRole('link', { name: 'Rita Nader' }));
    expect(router.state.location.pathname).toBe(`/users/${ID}`);
    expect(router.state.location.search).toBe('');
  });

  it('refuses a name of two characters on the page, with no call', async () => {
    const { calls } = setup();
    search(' Ri ');
    expect((await screen.findByRole('alert')).textContent).toBe('Type at least 3 characters.');
    expect(calls).toEqual([]);
  });

  it('sends a whole e-mail address in e-mail mode, even a short one', async () => {
    const { calls } = setup(() => ok({ rows: [], more_results: false }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Search by' }), {
      target: { value: 'email' },
    });
    search('a@b.test');
    expect(await screen.findByText('No member matches.')).toBeTruthy();
    expect(calls).toEqual([
      { name: 'admin_search_users', args: { p_mode: 'email', p_query: 'a@b.test' } },
    ]);
  });

  it('says when more than twenty members match', async () => {
    setup(() => ok({ ...found, more_results: true }));
    search('Rita');
    expect(await screen.findByText('More than 20 members match. Refine the name.')).toBeTruthy();
  });

  it('shows the console sentence when the search is refused, and no list', async () => {
    setup(() => refused('rate_limited', 429));
    search('Rita');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Too many actions in a short time',
    );
    expect(screen.queryByRole('list', { name: 'Search results' })).toBeNull();
  });

  it('does not send a refused search again when the window is focused again', async () => {
    const { calls } = setup(() => refused('rate_limited', 429));
    search('Rita');
    await screen.findByRole('alert');
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toHaveLength(1);
  });

  it('drops the earlier hits from view when the next query is refused', async () => {
    setup();
    search('Rita');
    await screen.findByRole('list', { name: 'Search results' });
    search(' Ri ');
    expect(await screen.findByText('Type at least 3 characters.')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Search results' })).toBeNull();
  });

  it('reads an account state or role this build does not know as a generic label', async () => {
    const odd = {
      rows: [{ ...found.rows[0], account_status: 'frozen', staff_roles: ['auditor'] }],
      more_results: false,
    };
    setup(() => ok(odd));
    search('Rita');
    const item = await screen.findByRole('listitem');
    expect(within(item).getByText('Unknown')).toBeTruthy();
    expect(within(item).getByText('Unknown role')).toBeTruthy();
  });
});
