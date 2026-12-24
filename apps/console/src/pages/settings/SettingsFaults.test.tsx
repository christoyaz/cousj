// The settings pages under failed re-reads and another admin's saves (console deep check of 24 Dec 2026, rows 7, 9,
// 10, 11 and 28; design 06 §8.2, §11).
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { QueryClient } from '@tanstack/react-query';
import { createQueryClient } from '../../api/query-client';
import { afterEach, describe, expect, it } from 'vitest';
import { consoleI18n } from '../../i18n';
import { fakeClient, ok, refused, renderPage, staffWhoami } from '../reports/testing';
import { RulesPage } from './RulesPage';
import { SettingsPage } from './SettingsPage';

const t = consoleI18n.t.bind(consoleI18n);
const AT = '2026-12-18T08:00:00+00:00';
const KEY = 'cancel.passenger_late_before';

const setting = (
  key: string,
  value: number,
  version: number,
  schema: Record<string, unknown> = {},
) => ({
  key,
  value,
  value_schema: { type: 'integer', ...schema },
  editable: true,
  group: key.startsWith('match.') ? 'match' : 'cancel',
  phase: 'Core',
  description_key: null,
  version,
  updated_at: AT,
  reason: null,
});

const pause = () => act(() => new Promise<void>((done) => setTimeout(done, 40)));

// The page under test. No test counts on how fast a reply comes: the helpers wait for it.
let page: { queries: QueryClient; reads: () => number };
/** Every read and save answered, the page rendered, and the focus it defers moved. */
const settled = async () => {
  await waitFor(() => expect(page.queries.isFetching() + page.queries.isMutating()).toBe(0), {
    timeout: 8000, // a failed read is tried once more, a second later
  });
  await pause();
  await pause();
};
/** The tab comes back: the registry is read again, and the answer is on the page. */
const comeBack = async () => {
  const before = page.reads();
  await act(() => {
    window.dispatchEvent(new Event('visibilitychange'));
    return Promise.resolve();
  });
  await waitFor(() => expect(page.reads()).toBeGreaterThan(before));
  await settled();
};
const field = () => screen.getByRole<HTMLInputElement>('spinbutton', { name: KEY, hidden: true });
const typeInto = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });
const review = () => screen.getByRole('button', { name: t('console.settings.review') });
const confirm = () => screen.queryByRole('button', { name: t('console.settings.confirm') });
const confirmSave = () =>
  fireEvent.click(screen.getByRole('button', { name: t('console.settings.confirm') }));
const giveReason = () =>
  typeInto(
    screen.getByRole('textbox', { name: t('console.reason.label') }),
    'Longer notice for the demo',
  );

/** The rules page as an admin, with another admin able to change either key under it. */
function open(state: { own: number; ownValue: number; other: number; readsFail: boolean }) {
  const { client, calls } = fakeClient((call) => {
    if (call.name === 'admin_whoami') return ok(staffWhoami(['admin']));
    if (call.name === 'admin_update_settings') {
      state.ownValue = 5;
      state.own += 1;
      return ok([{ key: KEY, value: 5, version: state.own, updated_at: AT }]);
    }
    if (state.readsFail && calls.some((c) => c.name === 'admin_update_settings'))
      return refused('internal_error', 500);
    return ok([
      setting(KEY, state.ownValue, state.own),
      setting('match.refine_top_n', 10, state.other),
    ]);
  });
  const queries = createQueryClient();
  page = {
    queries,
    reads: () =>
      calls.filter((c) => c.name !== 'admin_whoami' && c.name !== 'admin_update_settings').length,
  };
  renderPage(client, [{ path: '/rules', element: <RulesPage /> }], '/rules', queries);
  return { calls };
}
const start = () => ({ own: 3, ownValue: 2, other: 1, readsFail: false });

afterEach(cleanup);

describe('settings, another admin saves while this one types', () => {
  it('keeps the typed edit and the open dialog when a different key was saved', async () => {
    const state = start();
    open(state);
    await screen.findByRole('spinbutton', { name: KEY });
    typeInto(field(), '7');
    fireEvent.click(review());
    state.other = 2;
    await comeBack();
    expect(field().value).toBe('7');
    expect(screen.queryByRole('dialog')).not.toBeNull();
  });

  it('says so when the key being edited was saved by someone else', async () => {
    const state = start();
    open(state);
    await screen.findByRole('spinbutton', { name: KEY });
    typeInto(field(), '7');
    state.own = 4;
    state.ownValue = 3;
    await comeBack();
    expect(field().value).toBe('3');
    expect(screen.getByRole('alert').textContent).toBe(
      t('console.settings.conflict', { key: KEY }),
    );
  });
});

describe('settings, part of an open review is overtaken', () => {
  it('closes the dialog and says which key, so the rest is not saved unseen', async () => {
    const state = start();
    open(state);
    await screen.findByRole('spinbutton', { name: KEY });
    typeInto(field(), '7');
    typeInto(screen.getByRole('spinbutton', { name: 'match.refine_top_n' }), '12');
    fireEvent.click(review());
    state.own = 4;
    state.ownValue = 3;
    await comeBack();
    expect(screen.queryByRole('dialog')).toBeNull();
    const told = screen.getByRole('alert');
    expect(told.textContent).toBe(t('console.settings.conflict', { key: KEY }));
    // The focus moves a tick after the line appears (takeLostFocus), so it is waited for, not read at once.
    await waitFor(() => expect(document.activeElement).toBe(told));
  });

  it('says nothing about a key typed and then put back', async () => {
    const state = start();
    open(state);
    await screen.findByRole('spinbutton', { name: KEY });
    typeInto(field(), '7');
    typeInto(field(), '2');
    state.own = 4;
    state.ownValue = 3;
    await comeBack();
    expect(field().value).toBe('3');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says nothing about a key this admin saved, when another changes it later', async () => {
    const state = start();
    open(state);
    await screen.findByRole('spinbutton', { name: KEY });
    typeInto(field(), '5');
    fireEvent.click(review());
    giveReason();
    confirmSave();
    await settled();
    state.own += 1;
    state.ownValue = 9;
    await comeBack();
    expect(field().value).toBe('9');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('settings, what is typed stays as typed', () => {
  it('keeps the text while it passes through the saved value', async () => {
    const { client } = fakeClient((call) =>
      call.name === 'admin_whoami'
        ? ok(staffWhoami(['admin']))
        : ok([{ ...setting(KEY, 2, 1), value_schema: { type: 'array' }, value: ['mon'] }]),
    );
    renderPage(client, [{ path: '/rules', element: <RulesPage /> }], '/rules');
    const box = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: KEY });
    const saved = box.value;
    typeInto(box, `${saved}\n`);
    expect(box.value).toBe(`${saved}\n`);
  });

  it('leaves the focus where it is when another key is overtaken', async () => {
    const state = start();
    open(state);
    await screen.findByRole('spinbutton', { name: KEY });
    typeInto(field(), '7');
    const other = screen.getByRole('spinbutton', { name: 'match.refine_top_n' });
    other.focus();
    state.own = 4;
    state.ownValue = 3;
    await comeBack();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(document.activeElement).toBe(other);
  });

  it('drops the line about an overtaken key once something is saved', async () => {
    const state = start();
    open(state);
    await screen.findByRole('spinbutton', { name: KEY });
    typeInto(field(), '7');
    state.own = 4;
    state.ownValue = 3;
    await comeBack();
    expect(screen.getByRole('alert')).toBeTruthy();
    typeInto(screen.getByRole('spinbutton', { name: 'match.refine_top_n' }), '12');
    fireEvent.click(review());
    giveReason();
    confirmSave();
    await screen.findByText(t('console.settings.saved'));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('settings, after a save', () => {
  it('does not ask to save again when the read that follows fails', async () => {
    const state = { ...start(), readsFail: true };
    const { calls } = open(state);
    await screen.findByRole('spinbutton', { name: KEY });
    typeInto(field(), '5');
    fireEvent.click(review());
    giveReason();
    confirmSave();
    await settled();
    expect(confirm()).toBeNull();
    expect(field().value).toBe('5');
    expect(calls.filter((c) => c.name === 'admin_update_settings')).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('puts the focus on the saved line, not on the page body', async () => {
    open(start());
    await screen.findByRole('spinbutton', { name: KEY });
    typeInto(field(), '5');
    review().focus();
    fireEvent.click(review());
    giveReason();
    confirmSave();
    const line = await screen.findByText(t('console.settings.saved'));
    await settled(); // and it stays there, once everything the save started is over
    expect(document.activeElement).toBe(line);
  });
});

describe('settings, the role and the bounds', () => {
  it('shows a failed role read as an error, not as a page for admins', async () => {
    const { client } = fakeClient((call) =>
      call.name === 'admin_whoami' ? refused('internal_error', 500) : ok([]),
    );
    renderPage(client, [{ path: '/settings', element: <SettingsPage /> }], '/settings');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText(t('console.settings.adminOnly'))).toBeNull();
  });

  it('shows the bounds of a field before a mistake', async () => {
    const { client } = fakeClient((call) =>
      call.name === 'admin_whoami'
        ? ok(staffWhoami(['admin']))
        : ok([setting(KEY, 2, 1, { minimum: 1, maximum: 8760 })]),
    );
    renderPage(client, [{ path: '/rules', element: <RulesPage /> }], '/rules');
    const input = await screen.findByRole('spinbutton', { name: KEY });
    const hint = (input.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ');
    expect(hint).toContain(t('console.settings.issue.minimum', { bound: 1 }));
    expect(hint).toContain(t('console.settings.issue.maximum', { bound: 8760 }));
  });
});
