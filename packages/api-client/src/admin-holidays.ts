// The console's calendar calls (C08; 06 §9.8, §10): admin_list_holidays (moderator or admin, a read, not audited) and
// the writes, admin only with MFA and a recent SSO sign-in, each audited: admin_upsert_holiday, whose dry run counts
// the trips and booked passengers of the day and writes nothing, and admin_delete_holiday. They settle as the other
// reads do (first-run-reads.ts): the server's parsed error, a fault on the way, or `unknown` on a malformed answer. The
// caller owns the time limit and passes its abort signal. The server checks every rule.
import {
  parseAdminHolidays,
  parseHolidaySaved,
  type HolidayRow,
  type HolidaySaved,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

export type HolidayKind = 'public' | 'usj' | 'closure';

/** A row's fields as admin_upsert_holiday takes them; `local_date` and `campus_id` only when the row is new. */
export type HolidayFields = Partial<{
  id: string;
  local_date: string;
  campus_id: string | null;
  name: string;
  kind: HolidayKind;
  confirmed: boolean;
  source_url: string | null;
  note: string | null;
}>;

/** The part of a client the calendar calls use. */
export interface HolidayClient {
  rpc(
    name: 'admin_list_holidays',
    args: { p_campus_id?: string },
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'admin_upsert_holiday',
    args: {
      p_holiday: HolidayFields;
      p_cancel_booked: boolean;
      p_reason?: string;
      p_dry_run: boolean;
    },
  ): { abortSignal(signal: AbortSignal): Pending };
  rpc(
    name: 'admin_delete_holiday',
    args: { p_id: string; p_reason: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** Every calendar row; with a campus, its own and the all-campus ones (moderator or admin). */
export async function adminListHolidays(
  client: HolidayClient,
  campusId: string | null,
  signal: AbortSignal,
): Promise<RpcResult<HolidayRow[]>> {
  const args = campusId === null ? {} : { p_campus_id: campusId };
  return settle(
    await client.rpc('admin_list_holidays', args).abortSignal(signal),
    signal,
    parseAdminHolidays,
  );
}

export interface PreviewHolidayInput {
  holiday: HolidayFields;
}

/** The counts of a day before saving: no reason, nothing written (admin only). */
export async function adminPreviewHoliday(
  client: HolidayClient,
  input: PreviewHolidayInput,
  signal: AbortSignal,
): Promise<RpcResult<HolidaySaved>> {
  const answer = await client
    .rpc('admin_upsert_holiday', {
      p_holiday: input.holiday,
      p_cancel_booked: false,
      p_dry_run: true,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseHolidaySaved);
}

export interface SaveHolidayInput {
  holiday: HolidayFields;
  /** Cancel the booked trips of the day too. */
  cancelBooked: boolean;
  /** 10 to 500 characters, staff only. */
  reason: string;
}

/** Saves a row (admin only; audited): `past_date`, `duplicate_holiday`. */
export async function adminUpsertHoliday(
  client: HolidayClient,
  input: SaveHolidayInput,
  signal: AbortSignal,
): Promise<RpcResult<HolidaySaved>> {
  const answer = await client
    .rpc('admin_upsert_holiday', {
      p_holiday: input.holiday,
      p_cancel_booked: input.cancelBooked,
      p_reason: input.reason,
      p_dry_run: false,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseHolidaySaved);
}

export interface DeleteHolidayInput {
  holidayId: string;
  /** 10 to 500 characters, staff only. */
  reason: string;
}

/** Deletes a row that is not past (admin only; audited). */
export async function adminDeleteHoliday(
  client: HolidayClient,
  input: DeleteHolidayInput,
  signal: AbortSignal,
): Promise<RpcResult<true>> {
  const answer = await client
    .rpc('admin_delete_holiday', { p_id: input.holidayId, p_reason: input.reason })
    .abortSignal(signal);
  // The function returns nothing.
  return settle(answer, signal, (data) => (data === null || data === undefined ? true : null));
}
