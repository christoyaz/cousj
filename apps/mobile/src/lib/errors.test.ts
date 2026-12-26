import en from '@cousj/i18n/en.json';
import { FUNCTION_ERROR_CODES, RPC_ERROR_CODES, parseRpcError } from '@cousj/schemas';
import { CLIENT_ERROR_CODES, ERROR_PARAMS, errorText } from './errors';
import { createI18n } from './i18n';

const SERVER_ERROR_CODES = [...RPC_ERROR_CODES, ...FUNCTION_ERROR_CODES] as const;

const catalogue: Record<string, string> = en;
const REF = 'K7M2QX';

describe('errorText: a code becomes an i18n key and its parameters (05 §4.4)', () => {
  it.each(SERVER_ERROR_CODES)('gives the server code %s its own key', (code) => {
    expect(errorText({ code, params: {} }, REF)).toEqual({ key: `errors.${code}`, params: {} });
  });

  it.each([
    ['not_eligible', 'errors.not_eligible'],
    ['auth.cancelled', 'errors.auth.cancelled'],
    ['auth.session_expired', 'errors.auth.session_expired'],
    ['network', 'errors.network'],
    ['timeout', 'errors.timeout'],
  ] as const)('maps the client code %s to %s, with no parameter', (code, key) => {
    expect(errorText({ code }, REF)).toEqual({ key, params: {} });
  });

  it('says a weekly request can no longer be accepted when its weekly trip is gone (B37)', () => {
    const ended = { code: 'invalid_state' as const, params: { field: 'series' } };
    expect(errorText(ended, 'M29').key).toBe('errors.invalid_state.weekly_gone');
  });

  it('says the pending-request cap in its own words, not "try again in a minute" (05 §4.4)', () => {
    const params = { limit: 'request.max_pending_per_passenger', max: 5 };
    expect(errorText({ code: 'rate_limited', params }, REF)).toEqual({
      key: 'errors.rate_limited.pending_requests',
      params: {},
    });
    expect(errorText({ code: 'rate_limited', params: { limit: 20 } }, REF).key).toBe(
      'errors.rate_limited',
    );
  });

  it('says a closed chat is read-only, not "refresh and try again" (05 §4.4)', () => {
    expect(errorText({ code: 'invalid_state', params: { reason: 'read_only' } }, REF)).toEqual({
      key: 'errors.invalid_state.read_only',
      params: {},
    });
    expect(errorText({ code: 'invalid_state', params: {} }, REF).key).toBe('errors.invalid_state');
  });

  // 03 §4.8 as built (B35 part 2c): send_message refuses a line of moderation.denylist with invalid_input,
  it('says which refusals are the weekly switch, and what to do (B37)', () => {
    const held = { code: 'booking_conflict' as const, params: { field: 'scope' } };
    const gone = {
      code: 'invalid_input' as const,
      params: { field: 'scope', rule: 'not_available' },
    };
    expect(errorText(held, 'M27').key).toBe('errors.booking_conflict.weekly_seat');
    expect(errorText(gone, 'M27').key).toBe('errors.invalid_input.weekly_unavailable');
    const ended = { code: 'invalid_state' as const, params: { field: 'series' } };
    expect(errorText(ended, 'M29').key).toBe('errors.invalid_state.weekly_gone');
    expect(errorText({ code: 'booking_conflict', params: {} }, 'M27').key).toBe(
      'errors.booking_conflict',
    );
    expect(errorText({ code: 'invalid_input', params: { field: 'scope' } }, 'M27').key).toBe(
      'errors.invalid_input',
    );
  });

  // rule community_rules, "visibly": M42 says why (B35 part 3c). Another rule of invalid_input keeps the code's.
  it('words the car cap with its number, and an edit of a car in use with its own sentence', () => {
    expect(errorText({ code: 'limit_reached', params: { max: 3 } }, REF)).toEqual({
      key: 'errors.limit_reached',
      params: { max: 3 },
    });
    expect(errorText({ code: 'vehicle_in_use', params: { rule: 'identity' } }, REF)).toEqual({
      key: 'errors.vehicle_in_use.identity',
      params: {},
    });
    expect(errorText({ code: 'vehicle_in_use', params: {} }, REF).key).toBe(
      'errors.vehicle_in_use',
    );
  });

  it('maps invalid_input with the rule community_rules to its own sentence', () => {
    const refused = { field: 'body', rule: 'community_rules' };
    expect(errorText({ code: 'invalid_input', params: refused }, REF)).toEqual({
      key: 'errors.invalid_input.community_rules',
      params: {},
    });
    expect(
      errorText({ code: 'invalid_input', params: { field: 'body', rule: 'check' } }, REF),
    ).toEqual({
      key: 'errors.invalid_input',
      params: {},
    });
  });

  // 03 §1.3's codes the publish form checks itself before the call (05 M16, S0-101): the server's sentence,
  // with the values the form computed. No migration raises them yet (B28's database part will).
  it('maps the form checks promise_impossible and horizon_exceeded (min_lead) with their values', () => {
    const values = { minutes: 22, earliest: '07:52' };
    expect(errorText({ code: 'promise_impossible', params: values }, REF)).toEqual({
      key: 'errors.promise_impossible.drive',
      params: values,
    });
    expect(
      errorText({ code: 'horizon_exceeded', params: { rule: 'min_lead', ...values } }, REF),
    ).toEqual({ key: 'errors.horizon_exceeded.min_lead', params: values });
    // The server sends the earliest minute as an instant: the sentence shows it in Beirut (UTC+2 in winter).
    const sent = { minutes: 22, earliest: '2026-12-09T06:22:00+00:00' };
    expect(errorText({ code: 'promise_impossible', params: sent }, REF).params).toEqual({
      minutes: 22,
      earliest: '08:22',
    });
    expect(
      errorText({ code: 'horizon_exceeded', params: { rule: 'min_lead', ...sent } }, REF).params,
    ).toEqual({ minutes: 22, earliest: '08:22' });
    // Without usable values the general sentence reads.
    expect(errorText({ code: 'promise_impossible', params: { earliest: 'x' } }, REF)).toEqual({
      key: 'errors.promise_impossible',
      params: {},
    });
    expect(errorText({ code: 'horizon_exceeded', params: values }, REF)).toEqual({
      key: 'errors.horizon_exceeded',
      params: {},
    });
  });

  it('maps every code and every case to a key of en.json', () => {
    const errors = [
      ...SERVER_ERROR_CODES.map((code) => ({ code, params: {} })),
      ...CLIENT_ERROR_CODES.map((code) => ({ code })),
      {
        code: 'horizon_exceeded' as const,
        params: { rule: 'min_lead', minutes: 1, earliest: '07:52' },
      },
      { code: 'promise_impossible' as const, params: { minutes: 1, earliest: '07:52' } },
      { code: 'edge_blocked' as const, params: { supportId: '1234567890' } },
      { code: 'unknown' as const, params: {} },
    ];
    for (const error of errors) {
      expect(Object.keys(catalogue)).toContain(errorText(error, REF).key);
    }
  });

  it('reaches every errors.* key of en.json', () => {
    const reached = new Set<string>([
      ...SERVER_ERROR_CODES.map((code) => errorText({ code, params: {} }, REF).key),
      ...CLIENT_ERROR_CODES.map((code) => errorText({ code }, REF).key),
      errorText(
        { code: 'horizon_exceeded', params: { rule: 'min_lead', minutes: 1, earliest: '07:52' } },
        REF,
      ).key,
      errorText({ code: 'horizon_exceeded', params: { rule: 'past' } }, REF).key,
      errorText({ code: 'promise_impossible', params: { minutes: 1, earliest: '07:52' } }, REF).key,
      errorText({ code: 'edge_blocked', params: { supportId: '1234567890' } }, REF).key,
      errorText({ code: 'unknown', params: {} }, REF).key,
      errorText({ code: 'booking_conflict', params: { field: 'scope' } }, REF).key,
      errorText({ code: 'invalid_input', params: { field: 'scope', rule: 'not_available' } }, REF)
        .key,
      errorText({ code: 'invalid_input', params: { rule: 'community_rules' } }, REF).key,
      errorText({ code: 'vehicle_in_use', params: { rule: 'identity' } }, REF).key,
      errorText({ code: 'invalid_state', params: { field: 'series' } }, REF).key,
      errorText({ code: 'invalid_state', params: { reason: 'read_only' } }, REF).key,
      errorText(
        { code: 'rate_limited', params: { limit: 'request.max_pending_per_passenger' } },
        REF,
      ).key,
      errorText({ code: 'invalid_state', params: { rule: 'driver_not_started' } }, REF).key,
    ]);
    const keys = Object.keys(catalogue).filter((key) => key.startsWith('errors.'));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter((key) => !reached.has(key))).toEqual([]);
  });
});

describe('errorText: the parameters', () => {
  // i18next reads its own options from the object given to t(): a detail must never reach it as it came.
  const hostile = { ns: 'x', defaultValue: 'y', lng: 'cimode', table: 't' };

  it('passes nothing of the detail to a sentence with no placeholder', () => {
    expect(errorText({ code: 'invalid_input', params: hostile }, REF)).toEqual({
      key: 'errors.invalid_input',
      params: {},
    });
    const parsed = parseRpcError({
      code: 'PT429',
      message: 'rate_limited',
      details: '{"limit": 10, "retry_after_s": 42}',
      hint: 'errors.rate_limited',
    });
    expect(errorText(parsed, REF)).toEqual({ key: 'errors.rate_limited', params: {} });
  });

  it.each([...SERVER_ERROR_CODES, ...CLIENT_ERROR_CODES, 'unknown'] as const)(
    'gives %s only the placeholders its sentence names, whatever the detail holds',
    (code) => {
      const { key, params } = errorText(
        {
          code,
          params: {
            ...hostile,
            supportId: '1234567890',
            ref: 'theirs',
            minutes: 22,
            earliest: 'x',
            max: 3,
          },
        },
        REF,
      );
      expect(Object.keys(params).sort()).toEqual([...ERROR_PARAMS[key]].sort());
    },
  );

  it('renders the catalogue sentence, never a text of the detail', async () => {
    const i18n = await createI18n(catalogue);
    for (const code of SERVER_ERROR_CODES) {
      const { key, params } = errorText({ code, params: hostile }, REF);
      expect(i18n.t(key, params)).toBe(catalogue[key]);
    }
  });

  it('names, for every errors.* sentence, exactly the placeholders en.json has in it', () => {
    const inCatalogue = Object.fromEntries(
      Object.entries(catalogue)
        .filter(([key]) => key.startsWith('errors.'))
        .map(([key, sentence]) => [
          key,
          [...sentence.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g)].map((match) => match[1]).sort(),
        ]),
    );
    const named = Object.fromEntries(
      Object.entries(ERROR_PARAMS).map(([key, names]) => [key, [...names].sort()]),
    );
    expect(named).toEqual(inCatalogue);
  });

  it("keeps the code's own key for a reason or a rule that has no sentence of its own", () => {
    expect(errorText({ code: 'account_inactive', params: { reason: 'deleting' } }, REF).key).toBe(
      'errors.account_inactive',
    );
    expect(
      errorText({ code: 'invalid_input', params: { field: 'token', rule: 'format' } }, REF).key,
    ).toBe('errors.invalid_input');
    // A rule named like a property every object has is still only a rule.
    expect(errorText({ code: 'invalid_input', params: { rule: 'constructor' } }, REF).key).toBe(
      'errors.invalid_input',
    );
  });
});

describe('errorText: unknown', () => {
  it('gives errors.unknown with the reference, and nothing of what the server sent', () => {
    const parsed = parseRpcError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "profiles_pkey"',
      details: 'Key (user_id)=(00000000-0000-4000-8000-000000000001) already exists.',
    });
    expect(errorText(parsed, REF)).toEqual({ key: 'errors.unknown', params: { ref: REF } });
    expect(
      errorText({ code: 'unknown', params: { ref: 'theirs', table: 'x' } }, REF).params,
    ).toEqual({ ref: REF });
  });

  it('treats a code it has never seen as unknown', () => {
    expect(errorText({ code: 'a_code_from_a_newer_server', params: {} } as never, REF)).toEqual({
      key: 'errors.unknown',
      params: { ref: REF },
    });
    expect(errorText({ code: 'toString', params: {} } as never, REF).key).toBe('errors.unknown');
  });

  it('shows the reference its caller gives, and only that', () => {
    expect(errorText({ code: 'unknown', params: {} }, 'req-7f3a')).toEqual({
      key: 'errors.unknown',
      params: { ref: 'req-7f3a' },
    });
    // The reference is required: there is no default to fall back on.
    expect(errorText).toHaveLength(2);
  });

  it('has a sentence that shows the reference', () => {
    expect(catalogue['errors.unknown']).toContain('{{ref}}');
  });
});

describe('errorText: edge_blocked, an answer a network filter blocked (05 §4.4, ADD-SEC)', () => {
  it('shows the support ID when the block page gave one', () => {
    expect(
      errorText({ code: 'edge_blocked', params: { supportId: '18205860747014045721' } }, REF),
    ).toEqual({ key: 'errors.edge_blocked', params: { supportId: '18205860747014045721' } });
    expect(catalogue['errors.edge_blocked']).toContain('{{supportId}}');
  });

  it('uses the sentence without an ID when there is none', () => {
    expect(errorText({ code: 'edge_blocked' }, REF)).toEqual({
      key: 'errors.edge_blocked.no_id',
      params: {},
    });
    expect(errorText({ code: 'edge_blocked', params: {} }, REF).key).toBe(
      'errors.edge_blocked.no_id',
    );
    expect(catalogue['errors.edge_blocked.no_id']).not.toContain('{{');
  });

  it.each([
    { supportId: '', why: 'empty' },
    { supportId: '<b>1234</b>', why: 'markup from the block page' },
    { supportId: '1'.repeat(65), why: 'too long' },
    { supportId: 1234, why: 'not a text' },
    { supportId: { id: '1234' }, why: 'an object' },
  ])('refuses the support ID $supportId ($why): the page is not ours', ({ supportId }) => {
    expect(errorText({ code: 'edge_blocked', params: { supportId } }, REF)).toEqual({
      key: 'errors.edge_blocked.no_id',
      params: {},
    });
  });
});

describe('the sentences of the design (05 §4.4, S0-73, S0-76; docs/design/copy/en.draft.json)', () => {
  it.each([
    ['errors.not_eligible', "This account can't use CoUSJ."],
    ['errors.auth.cancelled', 'Sign-in was cancelled. You can try again.'],
    ['errors.auth.session_expired', 'Your session ended. Please sign in again.'],
    ['errors.network', 'No connection. Check your network and try again.'],
    ['errors.timeout', 'No connection. Check your network and try again.'],
    [
      'errors.edge_blocked',
      'Blocked by USJ network security. If this keeps happening, contact help with support ID {{supportId}}.',
    ],
    [
      'errors.edge_blocked.no_id',
      'Blocked by USJ network security. If this keeps happening, contact help.',
    ],
    ['errors.unknown', 'Something went wrong. Try again, or contact help with code {{ref}}.'],
    ['errors.driver_attestation_required', 'Confirm your licence and insurance to drive.'],
    ['errors.rate_limited', 'Too many actions in a short time. Try again later.'],
    ['errors.not_found', "This trip isn't available."],
    ['errors.horizon_exceeded', 'Trips can be published up to 7 days ahead.'],
    ['errors.pin_out_of_area', 'This point is outside the area CoUSJ serves for now.'],
    ['errors.trip_full', 'No seats left on this trip.'],
    ['errors.duplicate_request', 'You already asked for this trip.'],
    [
      'errors.invalid_input.community_rules',
      "This message goes against the community rules, so it wasn't sent.",
    ],
    [
      'errors.rate_limited.pending_requests',
      'You have too many open requests. Withdraw one first.',
    ],
    ['errors.invalid_state.read_only', 'This chat is read-only now.'],
  ])('%s reads as designed', (key, sentence) => {
    expect(catalogue[key]).toBe(sentence);
  });
});

describe('the sentences drafted for the codes the design does not word (B08b; until the student answers)', () => {
  it.each([
    ['errors.account_inactive', "Your account can't do this right now."],
    ['errors.forbidden', "You don't have permission to do this."],
    ['errors.invalid_input', "Something here isn't valid. Check it and try again."],
    ['errors.invalid_state', "This can't be done any more. Refresh and try again."],
    ['errors.involved_party', 'You are part of this report, so someone else has to handle it.'],
    [
      'errors.idempotency_key_reused',
      'This was already sent with different details. Please start again.',
    ],
    ['errors.reauth_required', 'For your safety, sign in again to do this.'],
    ['errors.already_has_role', 'This member already has this role.'],
    ['errors.last_admin', 'CoUSJ must keep at least one admin.'],
    ['errors.reason_required', 'Write a reason of 10 to 500 characters.'],
    ['errors.self_action_forbidden', "You can't do this to your own account."],
    ['errors.target_not_active', 'Roles can only be given to active members.'],
    // B28's database part: 05 §4.4 words booking_conflict with a {{time}} the server does not send yet, and
    // gives live_consent_required no sentence (it opens M38).
    ['errors.booking_conflict', 'This clashes with another trip or ride at the same time.'],
    [
      'errors.confirm_early_required',
      'This is earlier than the trip could arrive. Confirm to record it anyway.',
    ],
    [
      'errors.promise_impossible',
      'Your latest arrival is too early for this drive. Choose a later time.',
    ],
    [
      'errors.live_consent_required',
      'To offer rides, agree to share your live location during the trip.',
    ],
    ['errors.too_late', 'The time to do this has passed.'],
    ['errors.too_early', "It's too early for this. Try again closer to the time."],
  ])('%s has its drafted sentence', (key, sentence) => {
    expect(catalogue[key]).toBe(sentence);
  });
});
