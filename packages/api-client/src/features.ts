// The feature flags a member may read (design 03 §1.6): a table read of app_settings, where RLS gives a member
// the public and member rows only. Off when there is no row; a failed read is a fault, not "off".
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types.ts';
import { settle, type RpcResult } from './first-run-reads.ts';

export type Feature = 'offline_card';

export async function getFeature(
  client: SupabaseClient<Database>,
  feature: Feature,
  signal: AbortSignal,
): Promise<RpcResult<boolean>> {
  const answer = await client
    .from('app_settings')
    .select('value')
    .eq('key', `features.${feature}`)
    .abortSignal(signal);
  return settle(answer, signal, (rows) => {
    if (!Array.isArray(rows)) return null;
    const [row] = rows as { value?: unknown }[];
    return row?.value === true;
  });
}
