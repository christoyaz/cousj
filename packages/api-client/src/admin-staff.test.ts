// The console's Staff read (B41; 06 §9.6, §10): admin_list_staff() under the caller's abort signal, settled as the
// other reads do (the server's parsed error, a fault, or `unknown` on a malformed answer).
import { describe, expect, it } from 'vitest';
import { adminListStaff, type ListStaffClient } from '../index.ts';

const ADMIN = '00000000-0000-4000-8000-0000000000a1';
const body = [
  {
    user_id: ADMIN,
    display_name: 'Rita Nader',
    account_status: 'active',
    roles: [{ role: 'admin', granted_at: '2026-12-17T08:00:00+00:00', granted_by: null }],
    last_sign_in_at: null,
    mfa_enrolled: true,
  },
];

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

function rpcClient(answer: Answer) {
  const calls: { name: string; signal: AbortSignal }[] = [];
  const client: ListStaffClient = {
    rpc: (name) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push({ name, signal });
        return answer();
      },
    }),
  };
  return { client, calls };
}

describe('adminListStaff', () => {
  const signal = new AbortController().signal;

  it('calls admin_list_staff with no argument, under the caller signal', async () => {
    const { client, calls } = rpcClient(() =>
      Promise.resolve({ data: body, error: null, status: 200 }),
    );
    expect(await adminListStaff(client, signal)).toEqual({ data: body, error: null });
    expect(calls).toEqual([{ name: 'admin_list_staff', signal }]);
  });

  it('settles the server refusal as its parsed error', async () => {
    const { client } = rpcClient(() =>
      Promise.resolve({
        data: null,
        error: { code: 'PT403', message: 'forbidden', details: null, hint: 'errors.forbidden' },
        status: 403,
      }),
    );
    const result = await adminListStaff(client, signal);
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('forbidden');
  });

  it('settles a malformed answer as unknown', async () => {
    const { client } = rpcClient(() =>
      Promise.resolve({ data: { not: 'a list' }, error: null, status: 200 }),
    );
    const result = await adminListStaff(client, signal);
    expect(result.error?.code).toBe('unknown');
  });
});
