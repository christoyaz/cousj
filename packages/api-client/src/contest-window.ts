// The contest window (03 §3.12): the member setting `contest.window`, in whole minutes (24 h by default, 3 min in the
// demo's settings). The app_settings policy lets every signed-in member read the rows of visibility member (02 §12.2),
// so this is one table read under the caller's signal, never a write. The driver's absent sheet says the window the
// server will really apply, in place of a fixed "24 h".
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types.ts';
import { settle, type RpcResult } from './first-run-reads.ts';

/** The setting's minutes: a whole number of at least 1, from exactly one row; anything else is no answer. */
function parseContestWindow(rows: unknown): number | null {
  if (!Array.isArray(rows) || rows.length !== 1) return null;
  const row: unknown = rows[0];
  if (typeof row !== 'object' || row === null) return null;
  const value = (row as { value?: unknown }).value;
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : null;
}

/** The contest window, in minutes. A table read takes the real client (TS2589, as listCampuses). */
export async function getContestWindow(
  client: SupabaseClient<Database>,
  signal: AbortSignal,
): Promise<RpcResult<number>> {
  const answer = await client
    .from('app_settings')
    .select('value')
    .eq('key', 'contest.window')
    .abortSignal(signal);
  return settle(answer, signal, parseContestWindow);
}
