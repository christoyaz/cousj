// C15 Wallet (design 06 §9.15), the off switch only: admin turns paid rides off with a reason and the typed words.
// Queried by role and name (09 §4.10); the server's answers are faked at the client.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConsoleClient } from '../../api/client';
import { ConsoleClientProvider } from '../../api/client-context';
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
  write?: () => Answer;
} = {}) {
  const writes: unknown[] = [];
  let reads = 0;
  let on = enabled;
  const row = () => ({
    key: 'wallet.enabled',
    value: on,
    value_schema: { type: 'boolean' },
    editable: false,
    group: 'member',
    phase: 'X6',
    description_key: null,
    version: 1,
    updated_at: '2026-12-28T08:00:00+00:00',
    reason: null,
  });
  const client = {
    rpc: (name: string, args: unknown) => ({
      abortSignal: () => {
        if (name === 'admin_list_settings') {
          reads += 1;
          return Promise.resolve(read?.(reads) ?? ok([row()]));
        }
        writes.push(args);
        const answer = write();
        if (answer.error === null) on = false;
        return Promise.resolve(answer);
      },
    }),
  } as unknown as ConsoleClient;
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nextProvider i18n={consoleI18n}>
        <ConsoleClientProvider client={client}>
          <WalletPage />
        </ConsoleClientProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { writes };
}

const turnOff = () => screen.getByRole('button', { name: t('console.wallet.off.button') });

function confirmOff() {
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
  fireEvent.click(confirm);
}

afterEach(cleanup);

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
    group: 'member',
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
