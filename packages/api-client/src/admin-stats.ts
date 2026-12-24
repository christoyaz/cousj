// The console's Stats read (B95; 06 §9.14, §10; 09 §2.6): admin_stats(), aggregates for a period (not audited). The
// answer is parsed with @cousj/schemas and settles as the other reads do. The caller owns the time limit and passes
// its abort signal.
import { parseAdminStats, type AdminStats } from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** The part of a client adminStats uses; a SupabaseClient typed with the generated Database has it. */
export interface StatsClient {
  rpc(
    name: 'admin_stats',
    args: { p_from: string; p_to: string; p_campus_id?: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The numbers from `from` to `to` (Beirut days, both included, 366 at most), for every campus (null) or one. */
export async function adminStats(
  client: StatsClient,
  { from, to, campusId }: { from: string; to: string; campusId: string | null },
  signal: AbortSignal,
): Promise<RpcResult<AdminStats>> {
  const period = { p_from: from, p_to: to };
  const answer = await client
    .rpc('admin_stats', campusId === null ? period : { ...period, p_campus_id: campusId })
    .abortSignal(signal);
  return settle(answer, signal, parseAdminStats);
}
