// An RPC's error body (03 §1.3): PostgREST answers a raise with `code` (the SQLSTATE, `PT409`), `message` (the
// stable machine code), `details` (the raise's `detail`, a JSON object as text) and `hint` (`errors.<code>`).
// The fixtures below are the bodies of raises the migrations hold today; a body that is not one of the
// catalogue's becomes `unknown` and carries nothing of what the server sent.
import { describe, expect, it } from 'vitest';
import { FUNCTION_ERROR_CODES, RPC_ERROR_CODES, parseRpcError } from './rpc-error.ts';

describe('parseRpcError', () => {
  it("reads a catalogue error: the code, the detail's values as parameters and the hint", () => {
    // 20261113100000_b11b_private_helpers.sql, idem_begin: an unfinished call with the same key.
    expect(
      parseRpcError({
        code: 'PT409',
        message: 'invalid_state',
        details: '{"rpc" : "role_grant", "state" : "unfinished"}',
        hint: 'errors.invalid_state',
      }),
    ).toStrictEqual({
      code: 'invalid_state',
      params: { rpc: 'role_grant', state: 'unfinished' },
      hint: 'errors.invalid_state',
    });
    // The same file, rate_limit_hit: numbers stay numbers.
    expect(
      parseRpcError({
        code: 'PT429',
        message: 'rate_limited',
        details: '{"limit" : 10, "retry_after_s" : 42}',
        hint: 'errors.rate_limited',
      }),
    ).toStrictEqual({
      code: 'rate_limited',
      params: { limit: 10, retry_after_s: 42 },
      hint: 'errors.rate_limited',
    });
  });

  it('reads quote_expired, the raise of private.check_publish_quote (B15)', () => {
    // 20261128140000_b15_route_quotes.sql: an expired publish quote (03 §3.7).
    expect(
      parseRpcError({
        code: 'PT409',
        message: 'quote_expired',
        details: '{"field" : "p_route_quote_id"}',
        hint: 'errors.quote_expired',
      }),
    ).toStrictEqual({
      code: 'quote_expired',
      params: { field: 'p_route_quote_id' },
      hint: 'errors.quote_expired',
    });
  });

  it('reads a raise without a detail: no parameters', () => {
    // 20261112090000_b09_identity_roles_hooks.sql: raise ... 'PT404', message = 'not_found'.
    const expected = { code: 'not_found', params: {}, hint: 'errors.not_found' };
    expect(
      parseRpcError({
        code: 'PT404',
        message: 'not_found',
        details: null,
        hint: 'errors.not_found',
      }),
    ).toStrictEqual(expected);
    expect(
      parseRpcError({ code: 'PT404', message: 'not_found', hint: 'errors.not_found' }),
    ).toStrictEqual(expected);
  });

  it('keeps the code and drops a detail that is text, or JSON that is not an object', () => {
    for (const details of [
      'Role already held.',
      '{"field": ',
      '["a", "b"]',
      '"reason"',
      '7',
      'null',
      '',
    ]) {
      expect(
        parseRpcError({
          code: 'PT409',
          message: 'already_has_role',
          details,
          hint: 'errors.already_has_role',
        }),
      ).toStrictEqual({ code: 'already_has_role', params: {}, hint: 'errors.already_has_role' });
    }
  });

  it('keeps the code when the hint is missing or is not that of the code: the hint is then null', () => {
    for (const hint of [undefined, null, '', 'errors.not_found', 'Try again later.']) {
      expect(
        parseRpcError({
          code: 'PT403',
          message: 'forbidden',
          details: '{"reason" : "deleting"}',
          ...(hint === undefined ? {} : { hint }),
        }),
      ).toStrictEqual({ code: 'forbidden', params: { reason: 'deleting' }, hint: null });
    }
  });

  it('turns a code outside the catalogue into unknown and carries nothing of the body', () => {
    const unknown = { code: 'unknown', params: {}, hint: null };
    // An internal fault (b11b, private.setting): no hint, never shown.
    expect(
      parseRpcError({
        code: 'XX000',
        message: 'setting_missing',
        details: '{"key" : "trip.publish_min_lead"}',
        hint: null,
      }),
    ).toStrictEqual(unknown);
    // PostgreSQL's own error: its detail can hold a row's values, so none of it comes back.
    expect(
      parseRpcError({
        code: '23505',
        message: 'duplicate key value violates unique constraint "profile_private_email_key"',
        details: 'Key (email)=(karim.haddad@net.demo.usj.test) already exists.',
        hint: null,
      }),
    ).toStrictEqual(unknown);
    // PostgREST's own error.
    expect(
      parseRpcError({
        code: 'PGRST202',
        message:
          'Could not find the function public.no_such_rpc without parameters in the schema cache',
        details: 'Searched for the function public.no_such_rpc without parameters.',
        hint: 'Perhaps you meant to call the function public.get_public_config',
      }),
    ).toStrictEqual(unknown);
    // A code that only looks like one of ours, with a hint that claims to be.
    expect(
      parseRpcError({
        code: 'PT400',
        message: 'no_such_code',
        details: '{"field" : "x"}',
        hint: 'errors.no_such_code',
      }),
    ).toStrictEqual(unknown);
  });

  it('turns anything that is not an error body into unknown, and never throws', () => {
    const unknown = { code: 'unknown', params: {}, hint: null };
    for (const body of [
      null,
      undefined,
      '',
      'invalid_input',
      404,
      [],
      {},
      { message: 7 },
      { message: 'invalid_input', details: { field: 'p_limit' } },
      { message: 'invalid_input', hint: 7 },
      new Error('network'),
    ]) {
      expect(parseRpcError(body)).toStrictEqual(unknown);
    }
  });

  it("reads supabase-js's error object, an Error that holds the body's fields", () => {
    class PostgrestError extends Error {
      code = 'PT400';
      details = '{"field" : "p_window", "rule" : "positive"}';
      hint = 'errors.invalid_input';
    }
    expect(parseRpcError(new PostgrestError('invalid_input'))).toStrictEqual({
      code: 'invalid_input',
      params: { field: 'p_window', rule: 'positive' },
      hint: 'errors.invalid_input',
    });
  });
});

describe('RPC_ERROR_CODES', () => {
  it('lists the codes the migrations raise with a hint today, each once', () => {
    expect([...RPC_ERROR_CODES].sort()).toEqual([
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
    ]);
  });

  it('lists the codes the Edge Functions raise, apart from the migrations', () => {
    expect([...FUNCTION_ERROR_CODES]).toEqual([
      'pin_off_road',
      'route_too_short',
      'upstream_timeout',
    ]);
    const shared = FUNCTION_ERROR_CODES.filter((code) =>
      (RPC_ERROR_CODES as readonly string[]).includes(code),
    );
    expect(shared).toEqual([]);
  });

  it('reads pin_off_road, the trip-quote function raise', () => {
    expect(
      parseRpcError({
        code: 'PT400',
        message: 'pin_off_road',
        details: '{"field":"pin"}',
        hint: 'errors.pin_off_road',
      }),
    ).toStrictEqual({
      code: 'pin_off_road',
      params: { field: 'pin' },
      hint: 'errors.pin_off_road',
    });
  });
});
