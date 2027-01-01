// The console's read of members who search unusually often (B50; 08 V-10).
import { describe, expect, it } from 'vitest';
import { adminListSearchFlags, type SearchFlagsClient } from '../index.ts';

const body = { day: '2026-12-31', threshold: 150, total: 0, rows: [] };

function rpcClient() {
  const calls: { name: string; args: unknown }[] = [];
  const client: SearchFlagsClient = {
    rpc: (name, args) => ({
      abortSignal: () => {
        calls.push({ name, args });
        return Promise.resolve({ data: body, error: null, status: 200 });
      },
    }),
  };
  return { client, calls };
}

describe('adminListSearchFlags', () => {
  const signal = new AbortController().signal;

  it('asks for today with no argument, and for an earlier day by its date', async () => {
    const { client, calls } = rpcClient();
    expect(await adminListSearchFlags(client, null, signal)).toEqual({ data: body, error: null });
    await adminListSearchFlags(client, '2026-12-30', signal);
    expect(calls).toEqual([
      { name: 'admin_list_search_flags', args: {} },
      { name: 'admin_list_search_flags', args: { p_day: '2026-12-30' } },
    ]);
  });
});
