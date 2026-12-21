// SettingsHistoryDrawer (design 06 §10, B45 part 2c): a sheet that lists the saved versions of one registry key,
// newest first, with the old and new value, the reason and the time. It reads admin_settings_history only while it
// is open for a key, shows who saved nothing (the server never sends it), and shows a withheld value as a sentence.
// Queried by role and name (09 §4.10). The server's answer is faked at the client.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fakeClient,
  ok,
  refused,
  renderPage,
  type Answer,
  type Call,
} from '../pages/reports/testing';
import { SettingsHistoryDrawer } from './SettingsHistoryDrawer';

const AT = '2026-12-18T08:00:00+00:00';
const KEY = 'late.grace_s';

const versions = [
  { version: 3, old: 240, new: 'withheld', reason: 'Hidden value saved for the test', at: AT },
  { version: 2, old: 300, new: 240, reason: 'Shorter grace for the demo', at: AT },
  {
    version: 4,
    old: 'withheld',
    new: { start: '22:00', end: '07:00' },
    reason: 'An object value',
    at: AT,
  },
];

function setup(
  settingKey: string | null = KEY,
  answer: (call: Call) => Answer = () => ok(versions),
  onClose: () => void = () => undefined,
) {
  const { client, calls } = fakeClient(answer);
  renderPage(
    client,
    [
      {
        path: '/',
        element: <SettingsHistoryDrawer settingKey={settingKey} onClose={onClose} />,
      },
    ],
    '/',
  );
  return { calls, onClose };
}

afterEach(cleanup);

describe('SettingsHistoryDrawer', () => {
  it('reads nothing and shows nothing while no key is chosen', () => {
    const { calls } = setup(null);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls).toEqual([]);
  });

  it('reads the key once and lists each saved version as a row with its values and reason', async () => {
    const { calls } = setup();
    const dialog = await screen.findByRole('dialog', { name: `History of ${KEY}` });
    const table = await within(dialog).findByRole('table', {
      name: 'Saved versions of this setting',
    });
    expect(calls).toEqual([{ name: 'admin_settings_history', args: { p_key: KEY } }]);
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4); // the header and three versions
    const second = within(table).getByRole('row', { name: /Shorter grace for the demo/ });
    expect(within(second).getByText('300 → 240')).toBeTruthy();
    expect(within(second).getByRole('rowheader').textContent).toBe('2');
    expect(within(second).getByTitle('Beirut')).toBeTruthy();
  });

  it('keeps the order the server sent (newest first) and never shows a name column', async () => {
    setup();
    const table = await screen.findByRole('table');
    const heads = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(heads).toEqual(['Version', 'Saved', 'Change', 'Reason']);
    const first = within(table).getAllByRole('row')[1];
    expect(first?.textContent).toContain('Hidden value saved for the test');
  });

  it('shows a value the log withheld as a sentence, and an object value as JSON', async () => {
    setup();
    const table = await screen.findByRole('table');
    expect(within(table).getByText('240 → Not kept in the log')).toBeTruthy();
    expect(
      within(table).getByText('Not kept in the log → {"start":"22:00","end":"07:00"}'),
    ).toBeTruthy();
  });

  it('shows a number the log kept as text with a decimal comma as the number, and a missing reason in words', async () => {
    setup(KEY, () => ok([{ version: 2, old: '1,255', new: 2, reason: null, at: AT }]));
    const table = await screen.findByRole('table');
    expect(within(table).getByText('1.255 → 2')).toBeTruthy();
    expect(within(table).getByText('No reason on record')).toBeTruthy();
  });

  it('says so when the key has never been saved', async () => {
    setup(KEY, () => ok([]));
    expect(
      await screen.findByText('This setting has not been changed since it was first set.'),
    ).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows the console sentence for a refusal and no table', async () => {
    setup(KEY, () => refused('forbidden', 403));
    expect(await screen.findByText("You don't have permission to do this.")).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('calls onClose from the Close button', async () => {
    const onClose = vi.fn();
    setup(KEY, () => ok(versions), onClose);
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
