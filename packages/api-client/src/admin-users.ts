// The console's Users reads (B41; 06 §9.5, §10): the member search (admin_search_users, audited as user.search) and
// the member detail (admin_get_user, audited as user.view). Each answer is parsed with @cousj/schemas and settles as
// the other reads do (first-run-reads.ts): the server's parsed error (`rate_limited`, `invalid_input`, `not_found`),
// a fault on the way, or the `unknown` error on a malformed answer. The caller owns the time limit and passes its
// abort signal. The sanctions page reads the same RPCs through admin-sanctions.ts, which keeps fewer keys.
import {
  parseAdminUserDetail,
  parseAdminUserSearch,
  type UserDetail,
  type UserSearch,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

export type SearchUsersClient = {
  rpc(
    name: 'admin_search_users',
    args: { p_mode: string; p_query: string },
  ): { abortSignal(signal: AbortSignal): Pending };
};

export type GetUserClient = {
  rpc(
    name: 'admin_get_user',
    args: { p_user_id: string },
  ): { abortSignal(signal: AbortSignal): Pending };
};

/** At most 20 members: `email` is a whole address, `name` a fragment of three or more characters. */
export async function adminSearchUsers(
  client: SearchUsersClient,
  input: { mode: 'name' | 'email'; query: string },
  signal: AbortSignal,
): Promise<RpcResult<UserSearch>> {
  const answer = await client
    .rpc('admin_search_users', { p_mode: input.mode, p_query: input.query })
    .abortSignal(signal);
  return settle(answer, signal, parseAdminUserSearch);
}

/** One member's detail blocks (the e-mail only in an admin's answer). */
export async function adminGetUser(
  client: GetUserClient,
  userId: string,
  signal: AbortSignal,
): Promise<RpcResult<UserDetail>> {
  const answer = await client.rpc('admin_get_user', { p_user_id: userId }).abortSignal(signal);
  return settle(answer, signal, parseAdminUserDetail);
}
