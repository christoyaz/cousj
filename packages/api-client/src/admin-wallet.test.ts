// B87 (06 §9.15): the kill switch call settles as the other console calls do.
import { describe, expect, it } from 'vitest';
import { adminSetWalletEnabled, type SetWalletClient } from '../index.ts';

function rpcClient(data: unknown) {
  const calls: { name: string; args: unknown }[] = [];
  const client = {
    rpc: (name: string, args: unknown) => ({
      abortSignal: () => {
        calls.push({ name, args });
        return Promise.resolve({ data, error: null, status: 200 });
      },
    }),
  } as unknown as SetWalletClient;
  return { client, calls };
}

const input = { enabled: false, reason: 'Stopping the test money.', confirmText: 'PAID RIDES OFF' };

describe('adminSetWalletEnabled', () => {
  it('calls admin_set_wallet_enabled and returns what was given back', async () => {
    const { client, calls } = rpcClient({ enabled: false, holds_returned: 2, version: 3 });
    const result = await adminSetWalletEnabled(client, input, new AbortController().signal);
    expect(calls).toEqual([
      {
        name: 'admin_set_wallet_enabled',
        args: {
          p_enabled: false,
          p_reason: 'Stopping the test money.',
          p_confirm_text: 'PAID RIDES OFF',
        },
      },
    ]);
    expect(result).toEqual({ error: null, data: { enabled: false, holdsReturned: 2 } });
  });

  it('answers unknown for a malformed answer', async () => {
    const { client } = rpcClient({ enabled: 'no' });
    const result = await adminSetWalletEnabled(client, input, new AbortController().signal);
    expect(result.error?.code).toBe('unknown');
  });
});
