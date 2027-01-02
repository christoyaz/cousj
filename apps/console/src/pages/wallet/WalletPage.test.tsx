// C15 Wallet (design 06 §9.15), the off switch only: admin turns paid rides off with a reason and the typed words.
// Queried by role and name (09 §4.10); the server's answers are faked at the client.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConsoleClient } from '../../api/client';
import { ConsoleClientProvider } from '../../api/client-context';
import { AuthContext } from '../../auth/AuthProvider';
import { signInHeld } from '../../auth/sign-in-hold';
import { fakeAuth } from '../../auth/test-auth';
import { consoleI18n } from '../../i18n';
import { WalletPage } from './WalletPage';

const t = consoleI18n.t.bind(consoleI18n);
const REASON = 'Stopping the test money.';

type Answer = { data: unknown; error: unknown; status: number };
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });

function setup({
  enabled = true,
  read,
  write = () => ok({ enabled: false, holds_returned: 2, version: 3 }),
}: {
  enabled?: boolean;
  read?: (reads: number) => Answer | Promise<Answer>;
  write?: (signal: AbortSignal, attempt: number) => Answer | Promise<Answer>;
} = {}) {
  const writes: unknown[] = [];
  let reads = 0;
  let on = enabled;
  const row = () => ({
    key: 'wallet.enabled',
    value: on,
    value_schema: { type: 'boolean' },
    editable: false,
    group: 'wallet',
    phase: 'X6',
    description_key: null,
    version: 1,
    updated_at: '2026-12-28T08:00:00+00:00',
    reason: null,
  });
  const client = {
    rpc: (name: string, args: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        if (name === 'admin_list_settings') {
          reads += 1;
          // As the server does: a named group returns that group's rows only (the key's prefix).
          const { p_group: group } = args as { p_group?: string };
          return Promise.resolve(read?.(reads) ?? ok([row()])).then((answer) =>
            answer.error === null && group !== undefined
              ? ok((answer.data as { group: string }[]).filter((r) => r.group === group))
              : answer,
          );
        }
        writes.push(args);
        return Promise.resolve(write(signal, writes.length)).then((answer) => {
          if (answer.error === null) on = false;
          return answer;
        });
      },
    }),
  } as unknown as ConsoleClient;
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nextProvider i18n={consoleI18n}>
        <AuthContext.Provider value={fakeAuth()}>
          <ConsoleClientProvider client={client}>
            <WalletPage />
          </ConsoleClientProvider>
        </AuthContext.Provider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { writes };
}

const turnOff = () => screen.getByRole('button', { name: t('console.wallet.off.button') });

function fillOff() {
  fireEvent.click(turnOff());
  const dialog = within(screen.getByRole('dialog', { name: t('console.wallet.off.title') }));
  const confirm = dialog.getByRole('button', { name: t('console.wallet.off.confirm') });
  fireEvent.change(dialog.getByRole('textbox', { name: t('console.reason.label') }), {
    target: { value: REASON },
  });
  expect(confirm).toHaveProperty('disabled', true);
  fireEvent.change(
    dialog.getByRole('textbox', {
      name: t('console.reason.typeToConfirm', { word: 'PAID RIDES OFF' }),
    }),
    { target: { value: 'PAID RIDES OFF' } },
  );
  return confirm;
}

const confirmOff = () => fireEvent.click(fillOff());

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the wallet page', () => {
  it('says it is test money and whether paid rides are on', async () => {
    setup();
    expect(screen.getByText(t('console.wallet.testMode'))).toBeTruthy();
    expect(await screen.findByText(t('console.wallet.state.on'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: /turn paid rides on/i })).toBeNull();
  });

  it('turns paid rides off with a reason and the typed words', async () => {
    const { writes } = setup();
    await screen.findByText(t('console.wallet.state.on'));
    confirmOff();
    expect(await screen.findByText(t('console.wallet.off.done', { count: 2 }))).toBeTruthy();
    expect(writes).toEqual([
      { p_enabled: false, p_reason: REASON, p_confirm_text: 'PAID RIDES OFF' },
    ]);
    expect(await screen.findByText(t('console.wallet.state.off'))).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('still lets an admin switch off when the state cannot be read', async () => {
    const { writes } = setup({
      read: () => ({ data: null, error: { message: 'boom' }, status: 500 }),
    });
    expect(await screen.findByRole('alert')).toBeTruthy();
    confirmOff();
    await waitFor(() => expect(writes).toHaveLength(1));
  });

  const stateRow = {
    key: 'wallet.enabled',
    value: true,
    value_schema: { type: 'boolean' },
    editable: false,
    group: 'wallet',
    phase: 'X6',
    description_key: null,
    version: 1,
    updated_at: '2026-12-28T08:00:00+00:00',
    reason: null,
  };
  const hangsAfterFirst = (reads: number) =>
    reads === 1 ? ok([stateRow]) : new Promise<Answer>(() => undefined);
  const refusal = () => ({
    data: null,
    error: { code: 'PT401', message: 'reauth_required' },
    status: 401,
  });

  it('confirms the switch without waiting for the state to be read again', async () => {
    setup({ read: hangsAfterFirst });
    await screen.findByText(t('console.wallet.state.on'));
    confirmOff();
    expect(await screen.findByText(t('console.wallet.off.done', { count: 2 }))).toBeTruthy();
    expect(screen.getByText(t('console.wallet.state.off'))).toBeTruthy();
    expect(screen.queryByText(t('console.wallet.state.on'))).toBeNull();
  });

  it('shows a refusal without waiting for the state to be read again', async () => {
    setup({ read: hangsAfterFirst, write: refusal });
    await screen.findByText(t('console.wallet.state.on'));
    confirmOff();
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText(t('errors.reauth_required'))).toBeTruthy();
    const cancel = within(dialog).getByRole('button', { name: t('console.reason.cancel') });
    expect(cancel).toHaveProperty('disabled', false);
  });

  it('never shows a state it could not read again as current', async () => {
    const boom = { data: null, error: { message: 'boom' }, status: 500 };
    setup({ read: (reads) => (reads === 1 ? ok([stateRow]) : boom) });
    await screen.findByText(t('console.wallet.state.on'));
    confirmOff();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText(t('console.wallet.off.done', { count: 2 }))).toBeTruthy();
    expect(screen.queryByText(t('console.wallet.state.on'))).toBeNull();
  });

  const given = () => ok({ enabled: false, holds_returned: 2, version: 3 });
  const failed = { data: null, error: { message: 'boom' }, status: 500 };

  it('sends one call however fast Confirm is pressed twice', async () => {
    const { writes } = setup();
    await screen.findByText(t('console.wallet.state.on'));
    const go = fillOff();
    // Both clicks land before the page draws again, so the button is not yet disabled for the second.
    act(() => {
      go.click();
      go.click();
    });
    await screen.findByText(t('console.wallet.off.done', { count: 2 }));
    expect(writes).toHaveLength(1);
  });

  it('can be confirmed again after a refusal', async () => {
    const { writes } = setup({ write: (_, attempt) => (attempt === 1 ? failed : given()) });
    await screen.findByText(t('console.wallet.state.on'));
    const go = fillOff();
    fireEvent.click(go);
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    fireEvent.click(go);
    expect(await screen.findByText(t('console.wallet.off.done', { count: 2 }))).toBeTruthy();
    expect(writes).toHaveLength(2);
  });

  it('gives up on a call with no answer after 15 seconds, and the dialog works again', async () => {
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    setup({
      write: (signal) =>
        new Promise<Answer>((resolve) => {
          signal.addEventListener('abort', () =>
            resolve({ data: null, error: { message: 'aborted' }, status: 0 }),
          );
        }),
    });
    await screen.findByText(t('console.wallet.state.on'));
    confirmOff();
    const dialog = screen.getByRole('dialog');
    const cancel = within(dialog).getByRole('button', { name: t('console.reason.cancel') });
    await waitFor(() => expect(cancel).toHaveProperty('disabled', true));
    expect(timeout).toHaveBeenCalledWith(15_000);
    act(() => limit.abort());
    await waitFor(() => expect(cancel).toHaveProperty('disabled', false));
    expect(within(dialog).getByRole('alert')).toBeTruthy();
  });

  it('asks for the second factor inside the dialog and holds the page', async () => {
    setup({
      write: () => ({
        data: null,
        error: { code: 'PT401', message: 'mfa_required' },
        status: 401,
      }),
    });
    await screen.findByText(t('console.wallet.state.on'));
    confirmOff();
    const dialog = screen.getByRole('dialog');
    expect(
      await within(dialog).findByRole('textbox', { name: t('console.stepup.code') }),
    ).toBeTruthy();
    expect(signInHeld()).toBe(true);
  });

  it('drops the given back line if paid rides are on again', async () => {
    const onRow = () => ok([{ ...stateRow, value: true }]);
    setup({ read: onRow });
    await screen.findByText(t('console.wallet.state.on'));
    confirmOff();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByText(t('console.wallet.state.on'))).toBeTruthy();
    expect(screen.queryByText(t('console.wallet.off.done', { count: 2 }))).toBeNull();
  });

  it('keeps the dialog and says why when the server refuses', async () => {
    setup({
      write: () => ({
        data: null,
        error: { code: 'PT401', message: 'reauth_required' },
        status: 401,
      }),
    });
    await screen.findByText(t('console.wallet.state.on'));
    confirmOff();
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText(t('errors.reauth_required'))).toBeTruthy();
    expect(screen.queryByText(t('console.wallet.off.done', { count: 2 }))).toBeNull();
  });
});
