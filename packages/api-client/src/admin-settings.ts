// The console's settings calls (B45 part 2; 06 §9.9, §9.10, §10): admin_list_settings (a moderator reads the rules
// groups, an admin every group; not audited) and admin_update_settings (admin; a save of one or more keys, whole or
// not at all, one audit row per key). Each answer is parsed with @cousj/schemas and settles as the other calls do
// (first-run-reads.ts): the server's parsed error with its parameters (`version_conflict` carries the key and the
// version now stored), a fault on the way, or the `unknown` error on a malformed answer. The caller owns the time
// limit and passes its abort signal. admin_settings_history (admin only; not audited) reads the saved versions of one
// key for the history drawer (06 §10).
import {
  parseAdminSettings,
  parseSettingsHistory,
  parseSettingsSaved,
  type JsonValue,
  type SettingRow,
  type SettingSaved,
  type SettingVersion,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

export interface SettingChange {
  key: string;
  value: JsonValue;
  /** The version the key was read at; a newer one is a `version_conflict`. */
  expected_version: number;
}

type Call<Name extends string, Args> = {
  rpc(name: Name, args: Args): { abortSignal(signal: AbortSignal): Pending };
};

export type ListSettingsClient = Call<'admin_list_settings', { p_group?: string }>;
export type UpdateSettingsClient = Call<
  'admin_update_settings',
  { p_changes: SettingChange[]; p_reason: string }
>;

export type HistorySettingsClient = Call<'admin_settings_history', { p_key: string }>;

/** The registry rows of one group, or of every group the caller may read when `group` is null. */
export async function adminListSettings(
  client: ListSettingsClient,
  group: string | null,
  signal: AbortSignal,
): Promise<RpcResult<SettingRow[]>> {
  const args = group === null ? {} : { p_group: group };
  return settle(
    await client.rpc('admin_list_settings', args).abortSignal(signal),
    signal,
    parseAdminSettings,
  );
}

/** Saves the changes under one reason; the answer is the new version of each key. */
export async function adminUpdateSettings(
  client: UpdateSettingsClient,
  input: { changes: SettingChange[]; reason: string },
  signal: AbortSignal,
): Promise<RpcResult<SettingSaved[]>> {
  const answer = await client
    .rpc('admin_update_settings', { p_changes: input.changes, p_reason: input.reason })
    .abortSignal(signal);
  return settle(answer, signal, parseSettingsSaved);
}

/** The saved versions of one key, newest first (at most 100), never who saved them; `not_found` for an unknown key. */
export async function adminSettingsHistory(
  client: HistorySettingsClient,
  key: string,
  signal: AbortSignal,
): Promise<RpcResult<SettingVersion[]>> {
  return settle(
    await client.rpc('admin_settings_history', { p_key: key }).abortSignal(signal),
    signal,
    parseSettingsHistory,
  );
}
