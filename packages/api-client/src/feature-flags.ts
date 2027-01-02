// An extra's flag (05 §4.5; 02 §6.11.8): the `member` row `features.<name>` of app_settings, read after sign-in
// (get_public_config() holds no flag). On only for the JSON value true, as private.feature reads it (03 §1.2).
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types.ts';
import { settle, type RpcResult } from './first-run-reads.ts';

export type FeatureName =
  | 'group_chat'
  | 'impact'
  | 'live_traffic'
  | 'notification_preferences'
  | 'offline_card'
  | 'photos'
  | 'place_search'
  | 'pricing'
  | 'vehicles'
  | 'wallet';

/** The part of a client getFeatureFlag uses. The generated types give the columns; a narrower interface of
 * the query builder's chain is too deep for the type checker (TS2589). */
export type FeatureFlagClient = Pick<SupabaseClient<Database>, 'from'>;

export async function getFeatureFlag(
  client: FeatureFlagClient,
  name: FeatureName,
  signal: AbortSignal,
): Promise<RpcResult<boolean>> {
  const reply = await client
    .from('app_settings')
    .select('value')
    .eq('key', `features.${name}`)
    .abortSignal(signal)
    .maybeSingle();
  return settle(reply, signal, (row) => (row as { value?: unknown } | null)?.value === true);
}
