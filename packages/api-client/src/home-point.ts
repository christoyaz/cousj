// The member's home point (02 S0-124b): get_my_home_point() and set_my_home_point(p_lat, p_lng), the caller's
// own only; two nulls remove it. Both settle as the first run's reads do (first-run-reads.ts). The point is
// personal data: never log it or the answer.
import { parseHomePoint, type HomePoint } from '@cousj/schemas';
import type { Database } from './database.types.ts';
import { settle, type RpcResult } from './first-run-reads.ts';

type Pending = PromiseLike<Parameters<typeof settle>[0]>;

export interface HomePointClient {
  rpc(name: 'get_my_home_point'): { abortSignal(signal: AbortSignal): Pending };
}

export interface SetHomePointClient {
  rpc(
    name: 'set_my_home_point',
    args: Database['public']['Functions']['set_my_home_point']['Args'],
  ): { abortSignal(signal: AbortSignal): Pending };
}

export async function getMyHomePoint(
  client: HomePointClient,
  signal: AbortSignal,
): Promise<RpcResult<HomePoint>> {
  return settle(await client.rpc('get_my_home_point').abortSignal(signal), signal, parseHomePoint);
}

export async function setMyHomePoint(
  client: SetHomePointClient,
  point: { lat: number; lng: number } | null,
  signal: AbortSignal,
): Promise<RpcResult<HomePoint>> {
  // The generated Args say `number` (supabase gen types marks no argument nullable); two nulls remove the point.
  const answer = await client
    .rpc('set_my_home_point', {
      p_lat: (point?.lat ?? null) as number,
      p_lng: (point?.lng ?? null) as number,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseHomePoint);
}
