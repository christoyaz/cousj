// Error codes → messages (05 §4.4; 03 §1.3 owns the server codes): a server code, as @cousj/schemas'
// parseRpcError answers it, or one of the app's own codes becomes the i18n key `errors.<code>[.<case>]` and
// the parameters of its sentence, which are only the placeholders that sentence names. Every code of the
// server's catalogue has its own key. A code this build has never seen reads as `errors.unknown` with its
// caller's reference and nothing of what the server sent. Each key is marked with tk(), so the i18n check
// sees it used.
import { tk } from '@cousj/i18n';
import type { RpcError, RpcErrorCode } from '@cousj/schemas';

import { formatTime } from './time';

/** The app's own codes (05 §4.4): the sign-in's outcomes, a failed fetch, an answer a network filter blocked. */
export const CLIENT_ERROR_CODES = [
  'not_eligible',
  'auth.cancelled',
  'auth.session_expired',
  'network',
  'timeout',
  'edge_blocked',
] as const;

export type ClientErrorCode = (typeof CLIENT_ERROR_CODES)[number];

/** What errorText reads: a parsed RPC error, or a client code with its values. */
export interface AppError {
  code: RpcError['code'] | ClientErrorCode;
  params?: Record<string, unknown>;
}

const UNKNOWN = tk('errors.unknown');

/** Every code's sentence: a new code of RPC_ERROR_CODES fails typecheck here until it has its key. */
const KEYS = {
  account_inactive: tk('errors.account_inactive'),
  already_has_role: tk('errors.already_has_role'),
  booking_conflict: tk('errors.booking_conflict'),
  campus_in_use: tk('errors.campus_in_use'),
  confirm_early_required: tk('errors.confirm_early_required'),
  conversation_not_attached: tk('errors.conversation_not_attached'),
  driver_attestation_required: tk('errors.driver_attestation_required'),
  duplicate_holiday: tk('errors.duplicate_holiday'),
  duplicate_request: tk('errors.duplicate_request'),
  forbidden: tk('errors.forbidden'),
  fuel_price_invalid: tk('errors.fuel_price_invalid'),
  gate_too_far: tk('errors.gate_too_far'),
  horizon_exceeded: tk('errors.horizon_exceeded'),
  idempotency_key_reused: tk('errors.idempotency_key_reused'),
  insufficient_funds: tk('errors.insufficient_funds'),
  invalid_input: tk('errors.invalid_input'),
  invalid_state: tk('errors.invalid_state'),
  involved_party: tk('errors.involved_party'),
  last_active_campus: tk('errors.last_active_campus'),
  last_admin: tk('errors.last_admin'),
  late_fee_not_acknowledged: tk('errors.late_fee_not_acknowledged'),
  late_risk_not_acknowledged: tk('errors.late_risk_not_acknowledged'),
  price_changed: tk('errors.price_changed'),
  limit_reached: tk('errors.limit_reached'),
  live_consent_required: tk('errors.live_consent_required'),
  mfa_required: tk('errors.mfa_required'),
  not_found: tk('errors.not_found'),
  pin_off_road: tk('errors.pin_off_road'),
  past_date: tk('errors.past_date'),
  pin_out_of_area: tk('errors.pin_out_of_area'),
  promise_impossible: tk('errors.promise_impossible'),
  quote_expired: tk('errors.quote_expired'),
  rate_limited: tk('errors.rate_limited'),
  reason_required: tk('errors.reason_required'),
  reauth_required: tk('errors.reauth_required'),
  route_changed: tk('errors.route_changed'),
  route_too_short: tk('errors.route_too_short'),
  seat_unavailable: tk('errors.seat_unavailable'),
  self_action_forbidden: tk('errors.self_action_forbidden'),
  setting_not_editable: tk('errors.setting_not_editable'),
  stale_price: tk('errors.stale_price'),
  target_not_active: tk('errors.target_not_active'),
  too_early: tk('errors.too_early'),
  too_late: tk('errors.too_late'),
  trip_full: tk('errors.trip_full'),
  upstream_timeout: tk('errors.upstream_timeout'),
  vehicle_in_use: tk('errors.vehicle_in_use'),
  vehicle_required: tk('errors.vehicle_required'),
  version_conflict: tk('errors.version_conflict'),
  not_eligible: tk('errors.not_eligible'),
  'auth.cancelled': tk('errors.auth.cancelled'),
  'auth.session_expired': tk('errors.auth.session_expired'),
  network: tk('errors.network'),
  timeout: tk('errors.timeout'),
  edge_blocked: tk('errors.edge_blocked'),
} as const satisfies Record<RpcErrorCode | ClientErrorCode, string>;

/**
 * Where one code covers several cases, a case has its own sentence, `errors.<code>.<case>`: for a server
 * code the case is the detail's `reason`, `rule` or `limit` (03 §1.3), and each such sentence comes with the screen
 * that words it (05 §4.4); until then every case of a code reads as the code's sentence. The cases today: the
 * app's own, a blocked answer that gave no support ID, and M16's `horizon_exceeded` with `rule = 'min_lead'`
 * (S0-101), and send_message's refusal of a line against the community rules, `rule = 'community_rules'`
 * (03 §4.8 as built, B35 part 2c; worded by M42, part 3c), send_message's `reason = 'read_only'`, the
 * request's pending cap, `limit = 'request.max_pending_per_passenger'` (05 §4.4), and confirm_arrival's
 * refusal on a trip the driver never started, `rule = 'driver_not_started'` (03 §4.7).
 */
const CAR_IN_USE_EDIT = tk('errors.vehicle_in_use.identity');
const EDGE_BLOCKED_NO_ID = tk('errors.edge_blocked.no_id');
const HORIZON_MIN_LEAD = tk('errors.horizon_exceeded.min_lead');
const HORIZON_PAST = tk('errors.horizon_exceeded.past');
const PROMISE_DRIVE = tk('errors.promise_impossible.drive');
const COMMUNITY_RULES = tk('errors.invalid_input.community_rules');
// B37: the two refusals of a weekly request (create_ride_request, field scope), which the switch's owner can fix.
const WEEKLY_HELD = tk('errors.booking_conflict.weekly_seat');
const WEEKLY_GONE = tk('errors.invalid_input.weekly_unavailable');
// B37: accept_ride_request on a weekly request whose series no longer serves that weekday.
const WEEKLY_ENDED = tk('errors.invalid_state.weekly_gone');
const PENDING_REQUESTS = tk('errors.rate_limited.pending_requests');
const CHAT_READ_ONLY = tk('errors.invalid_state.read_only');
const DRIVER_NOT_STARTED = tk('errors.invalid_state.driver_not_started');

export type ErrorKey =
  | typeof UNKNOWN
  | typeof CAR_IN_USE_EDIT
  | typeof EDGE_BLOCKED_NO_ID
  | typeof HORIZON_MIN_LEAD
  | typeof HORIZON_PAST
  | typeof PROMISE_DRIVE
  | typeof COMMUNITY_RULES
  | typeof WEEKLY_HELD
  | typeof WEEKLY_GONE
  | typeof WEEKLY_ENDED
  | typeof PENDING_REQUESTS
  | typeof CHAT_READ_ONLY
  | typeof DRIVER_NOT_STARTED
  | (typeof KEYS)[keyof typeof KEYS];

export interface ErrorText {
  key: ErrorKey;
  /** The values the sentence shows. */
  params: Record<string, string | number>;
}

// The support ID comes from a page that is not ours (a network filter's block page): digits, letters and
// dashes only, or it is not shown.
const SUPPORT_ID = /^[A-Za-z0-9-]{1,64}$/;

const NONE: readonly string[] = [];

/**
 * The placeholders each sentence names, the only values it is ever given: i18next reads its own options
 * (`ns`, `lng`, `defaultValue` …) from the same object, so a detail never reaches it as the server sent it.
 * errors.test.ts holds this list to the `{{name}}` placeholders of en.json.
 */
export const ERROR_PARAMS: Record<ErrorKey, readonly string[]> = {
  ...(Object.fromEntries(Object.values(KEYS).map((key) => [key, NONE])) as Record<
    (typeof KEYS)[keyof typeof KEYS],
    readonly string[]
  >),
  [KEYS.edge_blocked]: ['supportId'],
  [EDGE_BLOCKED_NO_ID]: NONE,
  [KEYS.limit_reached]: ['max'],
  [CAR_IN_USE_EDIT]: NONE,
  [COMMUNITY_RULES]: NONE,
  [WEEKLY_HELD]: NONE,
  [WEEKLY_GONE]: NONE,
  [WEEKLY_ENDED]: NONE,
  [PENDING_REQUESTS]: NONE,
  [CHAT_READ_ONLY]: NONE,
  [DRIVER_NOT_STARTED]: NONE,
  [PROMISE_DRIVE]: ['minutes', 'earliest'],
  [HORIZON_MIN_LEAD]: ['minutes', 'earliest'],
  [HORIZON_PAST]: NONE,
  [UNKNOWN]: ['ref'],
};

/** The texts and numbers a sentence's placeholders name; nothing else of a detail is passed on. */
function values(key: ErrorKey, params: Record<string, unknown>): Record<string, string | number> {
  const kept: Record<string, string | number> = {};
  for (const name of ERROR_PARAMS[key]) {
    const value = Object.hasOwn(params, name) ? params[name] : undefined;
    if (typeof value === 'string' || typeof value === 'number') kept[name] = value;
  }
  return kept;
}

/**
 * The server's `earliest` is an instant (ISO text); a sentence shows it as a Beirut time ("08:22"), like every
 * time of the app (lib/time.ts). A value already written as a time, the form checks', passes as it is.
 */
function beirutTime(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (/^\d{2}:\d{2}$/.test(value)) return value;
  const at = /^\d{4}-\d{2}-\d{2}T/.test(value) ? new Date(value) : undefined;
  return at !== undefined && !Number.isNaN(at.getTime()) ? formatTime(at) : undefined;
}

/** The two parameters of a "{{minutes}} … {{earliest}}" sentence, or none when either is missing or odd. */
function minutesAndEarliest(
  params: Record<string, unknown>,
): Record<string, string | number> | undefined {
  const minutes = params['minutes'];
  const earliest = beirutTime(params['earliest']);
  return typeof minutes === 'number' && earliest !== undefined ? { minutes, earliest } : undefined;
}

/**
 * The key and the parameters of an error's sentence. `ref` is the reference `errors.unknown` shows: its
 * caller's own (a request id, once the fetch wrapper carries one), the same one it reports the error with.
 */
export function errorText(error: AppError, ref: string): ErrorText {
  const params = error.params ?? {};
  if (error.code === 'edge_blocked') {
    const supportId = params['supportId'];
    return typeof supportId === 'string' && SUPPORT_ID.test(supportId)
      ? { key: KEYS.edge_blocked, params: { supportId } }
      : { key: EDGE_BLOCKED_NO_ID, params: {} };
  }
  if (error.code === 'horizon_exceeded' && params['rule'] === 'min_lead') {
    const given = minutesAndEarliest(params);
    if (given !== undefined) return { key: HORIZON_MIN_LEAD, params: given };
  }
  // search_trips and offers refuse a time already passed with the same code as one too far ahead (03 §4.4).
  if (error.code === 'horizon_exceeded' && params['rule'] === 'past') {
    return { key: HORIZON_PAST, params: {} };
  }
  if (error.code === 'invalid_input' && params['rule'] === 'community_rules') {
    return { key: COMMUNITY_RULES, params: {} };
  }
  if (error.code === 'booking_conflict' && params['field'] === 'scope') {
    return { key: WEEKLY_HELD, params: {} };
  }
  if (
    error.code === 'invalid_input' &&
    params['field'] === 'scope' &&
    params['rule'] === 'not_available'
  ) {
    return { key: WEEKLY_GONE, params: {} };
  }
  if (error.code === 'invalid_state' && params['field'] === 'series') {
    return { key: WEEKLY_ENDED, params: {} };
  }
  if (error.code === 'rate_limited' && params['limit'] === 'request.max_pending_per_passenger') {
    return { key: PENDING_REQUESTS, params: {} };
  }
  if (error.code === 'invalid_state' && params['reason'] === 'read_only') {
    return { key: CHAT_READ_ONLY, params: {} };
  }
  if (error.code === 'invalid_state' && params['rule'] === 'driver_not_started') {
    return { key: DRIVER_NOT_STARTED, params: {} };
  }
  if (error.code === 'vehicle_in_use' && params['rule'] === 'identity') {
    return { key: CAR_IN_USE_EDIT, params: {} };
  }
  if (error.code === 'promise_impossible') {
    const given = minutesAndEarliest(params);
    if (given !== undefined) return { key: PROMISE_DRIVE, params: given };
  }
  // Only a code's own entry counts: "toString" is no code.
  const key = Object.hasOwn(KEYS, error.code) ? KEYS[error.code as keyof typeof KEYS] : undefined;
  return key === undefined
    ? { key: UNKNOWN, params: { ref } }
    : { key, params: values(key, params) };
}
