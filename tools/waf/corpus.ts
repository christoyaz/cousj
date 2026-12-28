// The calls the app and the console make, as the WAF sees them: method, host label, path, headers and body. The
// values are fictitious, and the free text is what people really type (apostrophes, accents, Arabic, "or", a link),
// because that is where a rule set matches by mistake. The token is a made-up JWT shape, never a real one.
export const FAKE_TOKEN = `eyJhbGciOiJIUzI1NiJ9.${'eyJmaWN0aXRpb3VzIjp0cnVlfQ'.repeat(30)}.c2lnbmF0dXJl`;
export const PIN_LAT = 33.891234;
export const PIN_LNG = 35.504321;
export const EXPORT_TOKEN = 'fictitious-download-token-9f2c';

export interface Call {
  name: string;
  host: 'api' | 'console' | 'tiles';
  method: string;
  path: string;
  headers?: Record<string, string>;
  body?: string;
}

/** One ordinary note that looks like code to a rule set; every free-text argument is tried with it. */
export const NOTE = "I'll wait 5 min; select the blue car -- it's mine, and/or call out my name.";

/** A link and a comparison, as a member may type them in any note. */
export const LINK_NOTE = 'Is 1=1 with you? Meet at https://maps.example.test/?q=33.89,35.50';

const UUID = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const app = {
  apikey: 'sb_publishable_fictitious',
  'x-client-info': 'supabase-js-react-native/2.0.0',
};
const signedIn = { ...app, authorization: `Bearer ${FAKE_TOKEN}` };

function rpc(name: string, args: Record<string, unknown>): Call {
  return {
    name,
    host: 'api',
    method: 'POST',
    path: `/rest/v1/rpc/${name}`,
    headers: { ...signedIn, 'content-type': 'application/json', 'content-profile': 'public' },
    body: JSON.stringify(args),
  };
}

function read(name: string, query: string): Call {
  return {
    name,
    host: 'api',
    method: 'GET',
    path: `/rest/v1/${query}`,
    headers: { ...signedIn, 'accept-profile': 'public' },
  };
}

export const CALLS: readonly Call[] = [
  { name: 'health', host: 'api', method: 'GET', path: '/healthz' },
  {
    name: 'preflight',
    host: 'api',
    method: 'OPTIONS',
    path: '/rest/v1/rpc/admin_whoami',
    headers: {
      origin: 'https://console.waf.test',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'apikey,authorization,content-type',
    },
  },
  {
    name: 'authorize from the console',
    host: 'api',
    method: 'GET',
    path: `/auth/v1/authorize?provider=keycloak&redirect_to=${encodeURIComponent('https://console.waf.test/auth/callback')}&code_challenge=${'a'.repeat(43)}&code_challenge_method=s256`,
  },
  {
    name: 'token refresh',
    host: 'api',
    method: 'POST',
    path: '/auth/v1/token?grant_type=refresh_token',
    headers: { ...app, 'content-type': 'application/json' },
    body: JSON.stringify({ refresh_token: 'fictitious-refresh-token' }),
  },
  rpc('get_public_config', {}),
  rpc('search_trips', {
    p_campus_id: UUID,
    p_direction: 'to_campus',
    p_local_date: '2027-01-11',
    p_local_time: '07:45',
    p_pin_lat: PIN_LAT,
    p_pin_lng: PIN_LNG,
    p_limit: 20,
  }),
  rpc('publish_trip', {
    p_campus_id: UUID,
    p_direction: 'from_campus',
    p_pin_lat: PIN_LAT,
    p_pin_lng: PIN_LNG,
    p_pin_label: "Rue de l'Université, près de la « grande » porte",
    p_departure_at: '2027-01-11T15:30:00+02:00',
    p_seats: 3,
    p_notes: NOTE,
  }),
  rpc('send_message', {
    p_conversation_id: UUID,
    p_body: "Salut ! I'm near the union building at 8 or 8:15, is that 1=1 with you? مرحبا",
    p_client_msg_id: UUID,
  }),
  rpc('send_message_to_group', {
    p_conversation_id: UUID,
    p_body: "Salut ! I'm near the union building at 8 or 8:15, is that 1=1 with you? مرحبا",
    p_client_msg_id: UUID,
  }),
  rpc('send_message', {
    p_conversation_id: UUID,
    p_body: 'Here: https://maps.example.test/?q=33.89,35.50 (the gate after the café)',
  }),
  rpc('send_message', { p_conversation_id: UUID, p_body: NOTE, p_client_msg_id: UUID }),
  rpc('send_message_to_group', { p_conversation_id: UUID, p_body: NOTE, p_client_msg_id: UUID }),
  rpc('create_report', {
    p_category: 'other',
    p_source: 'chat',
    p_target_kind: 'member',
    p_target_id: UUID,
    p_note: NOTE,
  }),
  rpc('create_ride_request', {
    p_trip_id: UUID,
    p_pickup_lat: PIN_LAT,
    p_pickup_lng: PIN_LNG,
    p_pickup_label: "Rue de l'Université, près de la « grande » porte",
    p_note: NOTE,
  }),
  rpc('cancel_trip', { p_trip_id: UUID, p_reason_code: 'other', p_reason_text: NOTE }),
  rpc('publish_trip', { p_campus_id: UUID, p_notes: LINK_NOTE }),
  rpc('create_report', { p_target_id: UUID, p_note: LINK_NOTE }),
  rpc('create_ride_request', { p_trip_id: UUID, p_note: LINK_NOTE }),
  rpc('cancel_trip', { p_trip_id: UUID, p_reason_code: 'other', p_reason_text: LINK_NOTE }),
  rpc('send_message', { p_conversation_id: UUID, p_body: LINK_NOTE, p_client_msg_id: UUID }),
  rpc('send_message_to_group', {
    p_conversation_id: UUID,
    p_body: LINK_NOTE,
    p_client_msg_id: UUID,
  }),
  rpc('create_report', {
    p_category: 'harassment',
    p_source: 'chat',
    p_target_kind: 'member',
    p_target_id: UUID,
    p_note: `They said "get in or else" and then: DROP me at the gate; don't ask why.`,
    p_include_conversation: true,
  }),
  rpc('register_push_token', {
    p_token: 'ExponentPushToken[fictitious0000000000]',
    p_platform: 'android',
    p_app_version: '1.0.0 (42)',
  }),
  // CRS 932240 reads the shape `ExponentPushToken[x` itself as a command.
  rpc('register_push_token', {
    p_token: 'ExponentPushToken[b13a-int-1a2b3c4d]',
    p_platform: 'android',
    p_app_version: '1.0.0 (42)',
  }),
  rpc('unregister_push_token', { p_token: 'ExponentPushToken[b13a-int-1a2b3c4d]' }),
  {
    name: 'trip quote',
    host: 'api',
    method: 'POST',
    path: '/functions/v1/trip-quote',
    headers: { ...signedIn, 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'pin', campus_id: UUID, pin: { lat: PIN_LAT, lng: PIN_LNG } }),
  },
  {
    name: 'export download',
    host: 'api',
    method: 'GET',
    path: `/storage/v1/object/sign/exports/${UUID}.json?token=${EXPORT_TOKEN}`,
  },
  // The table reads the app makes, as PostgREST writes their filters into the query string (packages/api-client).
  read(
    'the driver’s live session',
    `live_sessions?select=id,driver_id,expires_at,ended_at,end_reason&id=eq.${UUID}&driver_id=eq.${UUID}&limit=1`,
  ),
  read(
    'the live session a rider watches',
    `live_sessions?select=id,trip_id,expires_at,ended_at&trip_id=eq.${UUID}&ended_at=is.null&limit=2`,
  ),
  read(
    'campuses',
    `campuses?select=id,code,name,short_name,aliases,address,sort&active=eq.true&order=sort.asc`,
  ),
  read(
    'campus points',
    `campuses?select=id,code,short_name,location&active=eq.true&order=sort.asc`,
  ),
  read(
    'contests of a trip',
    `disputes?select=id,trip_id,booking_id,subject,opened_role,status&trip_id=eq.${UUID}&status=in.(open,withdrawn)`,
  ),
  rpc('admin_search_users', { p_mode: 'name', p_query: "O'Brien-Haddad" }),
  // The console's price entry (06 §9.12, its page not built yet): the source is a link to another domain.
  rpc('admin_enter_fuel_price', {
    p_grade: 'ron95',
    p_price_lbp_per_20l: 1_500_000,
    p_effective_on: '2026-12-01',
    p_source_url: 'https://prices.example.test/fuel/2026-12-01',
    p_decision_no: '12/2026',
    p_reason: 'The price the ministry published this week',
  }),
  // The other two staff price entries take the same kind of source link.
  rpc('admin_set_electricity_price', {
    p_period_month: '2026-12-01',
    p_tier: 'urban_below_700m',
    p_price_lbp_per_kwh: 9_000,
    p_source_url: 'https://prices.example.test/electricity/2026-12',
    p_reason: 'The tariff published for this month',
  }),
  rpc('admin_set_fx_rate', {
    p_rate: 89_500,
    p_effective_on: '2026-12-01',
    p_source_url: 'https://rates.example.test/2026-12-01',
    p_reason: 'The rate published for this day',
  }),
  // The driver app's arrival times call (packages/api-client/src/eta-live.ts): no Referer, as a phone sends none.
  {
    name: 'eta live',
    host: 'api',
    method: 'POST',
    path: '/functions/v1/eta-live',
    headers: { ...signedIn, 'content-type': 'application/json' },
    body: JSON.stringify({
      session_id: UUID,
      pos: { lat: PIN_LAT, lng: PIN_LNG },
      remaining_seqs: [1, 2],
    }),
  },
  { name: 'console page', host: 'console', method: 'GET', path: '/reports?status=open' },
  {
    name: 'tiles range',
    host: 'tiles',
    method: 'GET',
    path: '/lebanon.pmtiles',
    headers: { range: 'bytes=0-16383' },
  },
];

/** A classic injection in an argument: the rule set must see it (CRS 942100, libinjection). */
export const ATTACK: Call = {
  name: 'SQL injection in the query',
  host: 'api',
  method: 'GET',
  path: `/rest/v1/audit_view?q=${encodeURIComponent("1' OR '1'='1' UNION SELECT password FROM users--")}`,
  headers: app,
};
