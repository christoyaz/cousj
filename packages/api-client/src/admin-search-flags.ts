// The console's read of members who search unusually often (B50; 08 V-10): admin_list_search_flags(p_day), a
// moderator or an admin with MFA. Every call is audited (`search_flag.view`), so the caller does not repeat it by
// itself. Settles as the other reads do (first-run-reads.ts).
import { parseSearchFlags, type SearchFlags } from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

export interface SearchFlagsClient {
  rpc(
    name: 'admin_list_search_flags',
    args: { p_day?: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** `day` is a Beirut date (yyyy-mm-dd) at most two days back; null is today, decided by the server. */
export async function adminListSearchFlags(
  client: SearchFlagsClient,
  day: string | null,
  signal: AbortSignal,
): Promise<RpcResult<SearchFlags>> {
  const answer = await client
    .rpc('admin_list_search_flags', day === null ? {} : { p_day: day })
    .abortSignal(signal);
  return settle(answer, signal, parseSearchFlags);
}
