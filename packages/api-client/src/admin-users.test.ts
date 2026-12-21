// The console's member search (B41; 06 §9.5, §10): admin_search_users under the caller's abort
// signal, settled as the other reads do (the server's parsed error, a fault, or `unknown` on a malformed answer).
import { describe, expect, it } from 'vitest';
import {
  adminGetUser,
  adminSearchUsers,
  type GetUserClient,
  type SearchUsersClient,
} from '../index.ts';

const ID = '00000000-0000-4000-8000-0000000000a1';
const found = {
  rows: [
    {
      user_id: ID,
      display_name: 'Rita Nader',
      account_status: 'active',
      staff_roles: [],
      member_since: '2026-09',
    },
  ],
  more_results: false,
};

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

function rpcClient(answer: Answer) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: SearchUsersClient & GetUserClient = {
    rpc: (name: string, args: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push({ name, args, signal });
        return answer();
      },
    }),
  };
  return { client, calls };
}

const refusal =
  (message: string, status: number): Answer =>
  () =>
    Promise.resolve({
      data: null,
      error: { code: `PT${String(status)}`, message, details: null, hint: `errors.${message}` },
      status,
    });

describe('adminSearchUsers', () => {
  const signal = new AbortController().signal;

  it('sends the mode and the query as they are, under the caller signal', async () => {
    const { client, calls } = rpcClient(() =>
      Promise.resolve({ data: found, error: null, status: 200 }),
    );
    expect(await adminSearchUsers(client, { mode: 'name', query: 'Rita' }, signal)).toEqual({
      data: found,
      error: null,
    });
    expect(calls).toEqual([
      { name: 'admin_search_users', args: { p_mode: 'name', p_query: 'Rita' }, signal },
    ]);
  });

  it('settles the rate limit as its parsed error', async () => {
    const { client } = rpcClient(refusal('rate_limited', 429));
    const result = await adminSearchUsers(client, { mode: 'name', query: 'Rita' }, signal);
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('rate_limited');
  });

  it('settles a malformed answer as unknown', async () => {
    const { client } = rpcClient(() =>
      Promise.resolve({ data: { rows: 1 }, error: null, status: 200 }),
    );
    const result = await adminSearchUsers(client, { mode: 'email', query: 'a@b.test' }, signal);
    expect(result.error?.code).toBe('unknown');
  });
});

describe('adminGetUser', () => {
  const signal = new AbortController().signal;

  it('sends the user id under the caller signal', async () => {
    const { client, calls } = rpcClient(() =>
      Promise.resolve({ data: { nope: 1 }, error: null, status: 200 }),
    );
    const result = await adminGetUser(client, ID, signal);
    expect(calls).toEqual([{ name: 'admin_get_user', args: { p_user_id: ID }, signal }]);
    expect(result.error?.code).toBe('unknown');
  });

  it('settles not_found as its parsed error', async () => {
    const { client } = rpcClient(refusal('not_found', 404));
    const result = await adminGetUser(client, ID, signal);
    expect(result.error?.code).toBe('not_found');
  });
});
