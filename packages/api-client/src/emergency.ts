// X5's calls (05 M50; 03 §4.7; 09 §2.6): the two app_settings rows the emergency screen reads (member rows,
// 02 §6.11.8) and get_trip_share_card. Nothing here is logged: the card names people.
import {
  parseEmergencySettings,
  parseShareCard,
  type EmergencySettings,
  type ShareCard,
} from '@cousj/schemas';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types.ts';
import { settle, type RpcResult } from './first-run-reads.ts';

/** The flag and the numbers; null on a server error or a malformed answer. */
export async function getEmergencySettings(
  client: SupabaseClient<Database>,
  signal: AbortSignal,
): Promise<EmergencySettings | null> {
  const { data, error } = await client
    .from('app_settings')
    .select('key,value')
    .in('key', ['features.urgence', 'urgence.numbers'])
    .abortSignal(signal);
  return error === null ? parseEmergencySettings(data) : null;
}

export async function getTripShareCard(
  client: SupabaseClient<Database>,
  tripId: string,
  signal: AbortSignal,
): Promise<RpcResult<ShareCard>> {
  const answer = await client.rpc('get_trip_share_card', { p_trip_id: tripId }).abortSignal(signal);
  return settle(answer, signal, parseShareCard);
}
