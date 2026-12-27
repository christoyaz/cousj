// An RPC's error (03 §1.3). A function raises with `errcode = 'PTxxx', message = '<code>', detail = '<json>',
// hint = 'errors.<code>'`, and PostgREST answers with the body `{ code, message, details, hint }`: `code` is
// the SQLSTATE, `message` the stable machine code, `details` the detail's JSON object as text (or null),
// `hint` the i18n key. supabase-js hands the same four fields over on its error object.
//
// Only a code of the catalogue is read. Anything else (an internal fault, which has no hint; PostgreSQL's or
// PostgREST's own error; something that is no error body) becomes `unknown` and carries nothing of what the
// server sent, since such a message or detail can hold a row's values.
import { z } from 'zod';

/**
 * The catalogue: the codes the migrations raise with a hint today (`hint = 'errors.<code>'` under
 * supabase/migrations). A migration that raises a new code adds it here, with its `errors.<code>` string.
 */
export const RPC_ERROR_CODES = [
  'account_inactive',
  'already_has_role',
  'booking_conflict',
  'campus_in_use',
  'confirm_early_required',
  'conversation_not_attached',
  'driver_attestation_required',
  'duplicate_holiday',
  'duplicate_request',
  'forbidden',
  'fuel_price_invalid',
  'gate_too_far',
  'horizon_exceeded',
  'idempotency_key_reused',
  'insufficient_funds',
  'invalid_input',
  'invalid_state',
  'involved_party',
  'last_active_campus',
  'last_admin',
  'late_fee_not_acknowledged',
  'late_risk_not_acknowledged',
  'limit_reached',
  'live_consent_required',
  'mfa_required',
  'not_found',
  'past_date',
  'pin_out_of_area',
  'price_changed',
  'promise_impossible',
  'quote_expired',
  'rate_limited',
  'reason_required',
  'reauth_required',
  'route_changed',
  'seat_unavailable',
  'self_action_forbidden',
  'setting_not_editable',
  'stale_price',
  'target_not_active',
  'too_early',
  'too_late',
  'trip_full',
  'vehicle_in_use',
  'vehicle_required',
  'version_conflict',
] as const;

/**
 * The codes the Edge Functions raise themselves, in the same body shape (trip-quote: 03 §3.7, 04). No migration
 * raises them, so they stay out of RPC_ERROR_CODES (tools/checks/error-catalogue.test.ts compares that list with
 * the migrations). Each has its `errors.<code>` string.
 */
export const FUNCTION_ERROR_CODES = [
  'pin_off_road',
  'route_too_short',
  'upstream_timeout',
] as const;

export type RpcErrorCode = (typeof RPC_ERROR_CODES)[number] | (typeof FUNCTION_ERROR_CODES)[number];

/** A parsed error: the code, the detail's values (the string's parameters) and the server's i18n key. */
export interface RpcError {
  code: RpcErrorCode | 'unknown';
  params: Record<string, unknown>;
  hint: `errors.${RpcErrorCode}` | null;
}

const body = z.object({
  message: z.enum([...RPC_ERROR_CODES, ...FUNCTION_ERROR_CODES]),
  details: z.string().nullish(),
  hint: z.string().nullish(),
});

const detail = z.record(z.string(), z.unknown());

/** The detail's values when it is a JSON object, as every raise of ours writes it; nothing otherwise. */
function paramsOf(details: string | null | undefined): Record<string, unknown> {
  if (details === null || details === undefined) return {};
  let value: unknown;
  try {
    value = JSON.parse(details);
  } catch {
    return {};
  }
  const parsed = detail.safeParse(value);
  return parsed.success ? parsed.data : {};
}

/** Never throws. The hint is kept only when it is the code's own key, `errors.<code>`. */
export function parseRpcError(error: unknown): RpcError {
  const parsed = body.safeParse(error);
  if (!parsed.success) return { code: 'unknown', params: {}, hint: null };
  const { message: code, details, hint } = parsed.data;
  const own = `errors.${code}` as const;
  return { code, params: paramsOf(details), hint: hint === own ? own : null };
}
