// A re-read that fails must not leave old values looking current (console states check of 24 Dec 2026, F2; design 06
// §8.2).
import { onlineManager } from '@tanstack/react-query';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createQueryClient } from '../../api/query-client';
import { consoleI18n } from '../../i18n';
import { fakeClient, ok, refused, renderPage, staffWhoami } from '../reports/testing';
import { RulesPage } from './RulesPage';

const t = consoleI18n.t.bind(consoleI18n);
const KEY = 'cancel.passenger_late_before';
const row = {
  key: KEY,
  value: 2,
  value_schema: { type: 'integer' },
  editable: true,
  group: 'cancel',
  phase: 'Core',
  description_key: null,
  version: 1,
  updated_at: '2026-12-18T08:00:00+00:00',
  reason: null,
};
const comeBack = () =>
  act(() => {
    window.dispatchEvent(new Event('visibilitychange'));
    return Promise.resolve();
  });

afterEach(cleanup);

describe('settings, a re-read that fails', () => {
  it('says the values may be old, and stops saying it once they are read again', async () => {
    let broken = false;
    const { client } = fakeClient((call) => {
      if (call.name === 'admin_whoami') return ok(staffWhoami(['admin']));
      return broken ? refused('internal_error', 500) : ok([row]);
    });
    renderPage(client, [{ path: '/rules', element: <RulesPage /> }], '/rules', createQueryClient());
    await screen.findByRole('spinbutton', { name: KEY });
    expect(screen.queryByText(t('console.settings.stale'))).toBeNull();

    broken = true;
    await comeBack();
    // The failed read is tried once more, a second later.
    await waitFor(() => expect(screen.getByText(t('console.settings.stale'))).toBeTruthy(), {
      timeout: 4000,
    });
    expect(screen.getByRole('spinbutton', { name: KEY })).toBeTruthy();

    broken = false;
    await comeBack();
    await waitFor(() => expect(screen.queryByText(t('console.settings.stale'))).toBeNull());
  });

  it('says it offline too, in a live region that was already there', async () => {
    const { client } = fakeClient((call) =>
      call.name === 'admin_whoami' ? ok(staffWhoami(['admin'])) : ok([row]),
    );
    renderPage(client, [{ path: '/rules', element: <RulesPage /> }], '/rules', createQueryClient());
    await screen.findByRole('spinbutton', { name: KEY });
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    onlineManager.setOnline(false);
    try {
      await comeBack();
      await waitFor(() => expect(region.textContent).toBe(t('console.settings.stale')));
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
