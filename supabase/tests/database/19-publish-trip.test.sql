-- B28 part 2a, publish_trip (design 03 §1.3, §1.4, §1.5, §4.2, §8.2 T-TIME-4/4b, T-CAMP-2, T-CAMP-7, T-START-2;
-- 02 §6.3.3, §6.3.4; 04 §1.4, E11; 09 RU-HOR, RU-WIN, RU-SEAT): a one-off trip to or from one campus, with the
-- checks in 03 §4.2's order, its trip and two stops from the caller's publish quote, the live-location consent
-- guard (the student's answer of Sat 28 Nov 2026) and private.has_consent. Who may call it is the generated
-- matrix (supabase/tests/rpc/publish_trip.test.sql); this file proves the rules. Fictitious people and public
-- corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(132);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

create function pg_temp.cid(p_code text) returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.code = p_code
$$;

-- The instant of a Beirut wall-clock time p_days from today (03 §1.5).
create function pg_temp.at(p_days int, p_time time) returns timestamptz
language sql stable as $$
  select ((now() at time zone 'Asia/Beirut')::date + p_days + p_time) at time zone 'Asia/Beirut'
$$;

-- A publish quote of p_code, as svc.store_route_quote stores one: the driver's pin (lng, lat) and the campus's
-- reference point, origin then destination in the trip's direction, the origin at p_departure and the
-- destination p_duration seconds later; created p_age ago and valid 10 minutes from then. Written as the owner.
create function pg_temp.quote(p_code text, p_campus text, p_direction text default 'to_campus',
  p_lng float8 default 35.6267, p_lat float8 default 33.9817, p_duration int default 1320,
  p_age interval default '0', p_provider text default 'osrm', p_estimated boolean default false,
  p_label text default 'Kaslik', p_departure timestamptz default pg_temp.at(3, '07:30')) returns uuid
language plpgsql as $$
declare
  v uuid;
  v_home jsonb;
  v_campus jsonb;
  v_line geography;
begin
  select jsonb_build_object('point', jsonb_build_array(st_x(c.location::geometry), st_y(c.location::geometry)),
      'label', c.short_name),
    st_makeline(st_setsrid(st_makepoint(p_lng, p_lat), 4326), c.location::geometry)::geography
  into v_campus, v_line from public.campuses as c where c.code = p_campus;
  v_home := jsonb_build_object('point', jsonb_build_array(p_lng, p_lat), 'label', p_label);
  insert into private.route_quotes (mode, requested_by, inputs_hash, stops, route_line, distance_m, duration_s,
    detour_m, detour_s, provider, estimated, base_distance_m, base_duration_s, created_at, expires_at)
  values ('publish', pg_temp.uid(p_code), repeat('c', 64), jsonb_build_array(
      (case when p_direction = 'to_campus' then v_home else v_campus end)
        || jsonb_build_object('seq', 0, 'kind', 'origin', 'eta_at', p_departure),
      (case when p_direction = 'to_campus' then v_campus else v_home end)
        || jsonb_build_object('seq', 1, 'kind', 'destination', 'eta_at', p_departure + make_interval(secs => p_duration))),
    v_line, 20300, p_duration, 0, 0, p_provider, p_estimated, 20300, p_duration, now() - p_age, now() - p_age + interval '10 minutes')
  returning id into v;
  return v;
end;
$$;

-- The call of publish_trip with the named arguments replaced by the given SQL expressions, each evaluated
-- here as the owner, so the persona's statement holds literals only. The default: U-DRV's Q0 trip from the
-- Kaslik corner to CST in three days, 07:30 with the promise 08:15, 3 seats. A call that moves the departure
-- and names no quote gets U-DRV's CST quote for that departure, as the app quotes the time it publishes (the
-- quote must be for the same departure, B28 quote-departure check).
create function pg_temp.pub(p_over jsonb default '{}') returns text
language plpgsql as $$
declare
  c_types constant jsonb := '{"p_direction": "text", "p_campus_id": "uuid", "p_pin_lat": "float8",
    "p_pin_lng": "float8", "p_pin_label": "text", "p_departure_at": "timestamptz", "p_latest_arrival_at": "timestamptz",
    "p_repeat": "jsonb", "p_seats": "smallint", "p_notes": "text", "p_price_mode": "text", "p_price_cap_minor": "bigint",
    "p_vehicle_id": "uuid", "p_instant_booking": "boolean", "p_route_quote_id": "uuid", "p_client_request_id": "uuid"}';
  v_args jsonb := jsonb_build_object('p_direction', '''to_campus''', 'p_campus_id', 'pg_temp.cid(''CST'')',
    'p_pin_lat', '33.9817', 'p_pin_lng', '35.6267', 'p_departure_at', 'pg_temp.at(3, ''07:30'')',
    'p_latest_arrival_at', 'pg_temp.at(3, ''08:15'')', 'p_seats', '3',
    'p_route_quote_id', '''a1500000-0000-4000-8000-000000000001''') || p_over;
  v_key text;
  v_lit text;
  v_parts text[] := '{}';
begin
  if p_over ? 'p_departure_at' and not p_over ? 'p_route_quote_id' then
    v_args := v_args || jsonb_build_object('p_route_quote_id',
      format('pg_temp.quote(''U-DRV'', ''CST'', p_departure => (%s)::timestamptz)', p_over ->> 'p_departure_at'));
  end if;
  for v_key in select k from jsonb_object_keys(v_args) as k order by k loop
    execute format('select quote_nullable((%s)::%s)', v_args ->> v_key, c_types ->> v_key) into v_lit;
    v_parts := v_parts || format('%s => %s::%s', v_key, v_lit, c_types ->> v_key);
  end loop;
  return 'select public.publish_trip(' || array_to_string(v_parts, ', ') || ')';
end;
$$;

-- Runs a statement as a persona: {"ok": result}, or {state, message, detail, hint}. p_keep false (the default)
-- always rolls the call back, so a check leaves no trip and no rate-limit hit behind.
create function pg_temp.call(p_code text, p_sql text, p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
  v_hint text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    v := jsonb_build_object('ok', v);
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail,
        v_hint = pg_exception_hint;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end,
        'hint', nullif(v_hint, ''));
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- The outcome of a call as one word: 'ok', or the error's code and its detail's rule when it has one.
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok'
    else concat_ws(' ', p ->> 'message', p #>> '{detail,rule}') end
$$;

create function pg_temp.try(p_over jsonb default '{}', p_code text default 'U-DRV') returns text
language sql as $$
  select pg_temp.out(pg_temp.call(p_code, pg_temp.pub(p_over)))
$$;

-- A setting's value, as the console would set it (owner write, validated by the settings registry).
create function pg_temp.set(p_key text, p_value jsonb) returns void
language sql as $$
  update public.app_settings set value = p_value where key = p_key
$$;

-- 1. The function (03 §1.1).
select ok((select p.prosecdef and p.proconfig = array['search_path=""'] from pg_catalog.pg_proc as p
  where p.oid = 'public.publish_trip'::regproc), 'publish_trip is security definer with search_path = ''''');
select ok(not has_function_privilege('anon', 'public.publish_trip'::regproc, 'execute'), 'anon cannot execute publish_trip');
select ok(has_function_privilege('authenticated', 'public.publish_trip'::regproc, 'execute'),
  'authenticated can execute publish_trip');
select ok(not has_function_privilege('authenticated', 'private.has_consent(uuid, public.consent_purpose, text)', 'execute'),
  'private.has_consent is the owner''s only');

-- 2. The happy path: U-DRV to CST in four days with Q0, kept (03 §4.2 Effects; 02 §6.3.3, §6.3.4). The other
-- calls default to day 3 and are rolled back.
create temp table happy as select '{"p_client_request_id": "''c2800000-0000-4000-8000-000000000001''", "p_departure_at": "pg_temp.at(4, ''07:30'')", "p_latest_arrival_at": "pg_temp.at(4, ''08:15'')"}'::jsonb
  || jsonb_build_object('p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CST', p_departure => pg_temp.at(4, '07:30')))) as o;
create temp table published as select pg_temp.call('U-DRV', pg_temp.pub((select o from happy)), true) as r;
select is((select r #>> '{ok,series_id}' from published), null, 'a one-off publish has no series');
select is((select jsonb_array_length(r #> '{ok,trip_ids}') from published), 1, 'it returns one trip id');
select is((select (r #>> '{ok,first_departure_at}')::timestamptz from published), pg_temp.at(4, '07:30'),
  'first_departure_at is the departure');
create temp table t as select tr.* from public.trips as tr
where tr.id = (select (r #>> '{ok,trip_ids,0}')::uuid from published);
select is((select row(t.driver_id = pg_temp.uid('U-DRV'), t.campus_id = pg_temp.cid('CST'), t.direction, t.status,
    t.occurrence_date = (now() at time zone 'Asia/Beirut')::date + 4, t.seats_total, t.seats_booked, t.home_label,
    t.payment_mode)::text from t),
  '(t,t,to_campus,scheduled,t,3,0,Kaslik,none)',
  'the trip: the driver, CST, to the campus, scheduled, the Beirut date, 3 seats, the quote''s label, no payment');
select is((select row(t.departure_at = pg_temp.at(4, '07:30'), t.latest_arrival_at = pg_temp.at(4, '08:15'),
    t.planned_arrival_at = pg_temp.at(4, '07:52'), t.window_end_at = pg_temp.at(4, '08:45'))::text from t),
  '(t,t,t,t)', 'the times: departure, promise, the quote''s 22 min shifted to the departure, the window to promise + 30 min');
select is((select row(t.route_version, t.route_status, t.route_distance_m, t.route_duration_s, t.base_distance_m,
    t.base_duration_s, t.route_line is not null)::text from t),
  '(1,ready,20300,1320,20300,1320,t)', 'the route from the quote, at route_version 1');
select ok((select st_distance(t.home_pin, st_setsrid(st_makepoint(35.6267, 33.9817), 4326)::geography) < 0.01 from t),
  'the departure pin is the sent pin');
create temp table rounded as select pg_temp.call('U-DRV', pg_temp.pub(jsonb_build_object('p_pin_lat', '33.981712',
  'p_pin_lng', '35.626712', 'p_departure_at', 'pg_temp.at(3, ''12:00'')', 'p_latest_arrival_at', 'pg_temp.at(3, ''12:45'')',
  'p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CST', p_lng => 35.626712, p_lat => 33.981712,
    p_provider => 'fallback', p_estimated => true, p_departure => pg_temp.at(3, '12:00'))))), true) as r;
select is((select row(st_y(tr.home_pin::geometry), st_x(tr.home_pin::geometry), tr.route_status)::text
    from public.trips as tr where tr.id = (select (r #>> '{ok,trip_ids,0}')::uuid from rounded)),
  '(33.98171,35.62671,estimated)', 'the pin is stored to 5 decimals (02 §1.2), and an estimated quote''s route is estimated (round 1)');
select is((select st_y(s.point::geometry)::text from public.trip_stops as s
  where s.trip_id = (select (r #>> '{ok,trip_ids,0}')::uuid from rounded) and s.seq = 0), '33.98171', 'so is the driver''s stop');
select is((select string_agg(row(s.seq, s.kind, s.owner_id = pg_temp.uid('U-DRV'), s.label, s.status)::text, ' '
    order by s.seq) from public.trip_stops as s where s.trip_id = (select id from t)),
  '(0,origin,t,Kaslik,pending) (1,destination,,"CST Mar Roukoz",pending)',
  'two stops: the driver''s pin, then CST with no owner');
select ok((select bool_and(case s.seq
      when 0 then s.planned_eta_at = pg_temp.at(4, '07:30') and s.leg_distance_m is null
      else s.planned_eta_at = pg_temp.at(4, '07:52') and s.leg_distance_m = 20300 and s.leg_duration_s = 1320
        and st_distance(s.point, (select c.location from public.campuses as c where c.code = 'CST')) < 0.01 end)
    from public.trip_stops as s where s.trip_id = (select id from t)),
  'the stops'' ETAs, the leg on the campus stop, at the campus''s reference point');
select is((select row(a.actor_id = pg_temp.uid('U-DRV'), a.entity, a.entity_id = (select id::text from t),
    a.diff = jsonb_build_object('campus_id', pg_temp.cid('CST'), 'direction', 'to_campus'))::text
    from private.audit_log as a where a.action = 'trip.publish' and a.entity_id = (select id::text from t)), '(t,trip,t,t)',
  'one trip.publish audit row: the campus and the direction, no coordinate (suggested; doc item 15)');

-- 3. Idempotency (03 §1.4).
select is(pg_temp.call('U-DRV', pg_temp.pub((select o from happy)), true),
  (select r from published), 'a replay with the same key returns the same response');
select is((select count(*)::int from public.trips as tr where tr.driver_id = pg_temp.uid('U-DRV')
  and tr.occurrence_date = (now() at time zone 'Asia/Beirut')::date + 4), 1, 'and creates no second trip');
set local timezone = 'Asia/Beirut';
select is(pg_temp.call('U-DRV', pg_temp.pub((select o from happy)), true), (select r from published),
  'a replay from a session in another zone returns the same response: the instants are hashed zone-free (round 2)');
set local timezone = 'UTC';
select is(pg_temp.try((select o from happy) || '{"p_seats": "2"}'),
  'idempotency_key_reused', 'the same key with other arguments is refused');

-- 4. Who may publish (03 §1.2; the matrix has every persona).
select is(pg_temp.try('{}', 'U-ACC'), 'driver_attestation_required', 'a member with no driver attestation is refused');
select is(pg_temp.try('{}', 'U-SUS'), 'account_inactive', 'a suspended member is refused');
select is(pg_temp.try('{}', 'MOD'), 'driver_attestation_required', 'a moderator has no driver bypass (suggested; doc item 15)');

-- 5. The campus and the direction (03 §4.2 step 2; T-CAMP-2).
select is(pg_temp.try('{"p_campus_id": "pg_temp.cid(''FXTC'')"}'), 'not_found', 'a closed campus is not_found');
select is(pg_temp.try('{"p_campus_id": "null"}'), 'not_found', 'no campus is not_found');
select is(pg_temp.try('{"p_campus_id": "gen_random_uuid()"}'), 'not_found', 'an unknown campus is not_found');
update public.campuses set active = true where code = 'FXTC';
select is(pg_temp.try(jsonb_build_object('p_campus_id', 'pg_temp.cid(''FXTC'')',
  'p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'FXTC')))), 'ok', 'the same campus once opened is accepted');
update public.campuses set active = false where code = 'FXTC';
select is(pg_temp.try('{"p_direction": "''sideways''"}'), 'invalid_input one_of', 'an unknown direction is refused');
select is(pg_temp.try('{"p_pin_lat": "null"}'), 'invalid_input lat_lng', 'a missing latitude is refused');
select is(pg_temp.try('{"p_pin_lng": "181"}'), 'invalid_input lat_lng', 'a longitude out of range is refused');

-- 6. The quote (03 §4.2 step 3; B15's private.check_publish_quote).
select is(pg_temp.try('{"p_route_quote_id": "gen_random_uuid()"}'), 'invalid_input quote_unknown', 'an unknown quote');
select is(pg_temp.try(jsonb_build_object('p_route_quote_id', quote_literal(pg_temp.quote('U-UNR', 'CST'))), 'U-DRV'),
  'invalid_input quote_unknown', 'another member''s quote is unknown to the caller');
select is(pg_temp.try('{"p_campus_id": "pg_temp.cid(''CSM'')"}'), 'invalid_input quote_mismatch',
  'a quote computed for another campus never passes');
select is(pg_temp.try(jsonb_build_object('p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CST', p_age => '11 minutes')))),
  'quote_expired', 'an expired quote');
-- The quote's drive is the one for its own departure (04 §3.4: the time of day and the holidays change it), so a
-- quote made for another departure never passes (security review of B15 part 3d; B28 quote-departure check).
select is(pg_temp.try(jsonb_build_object('p_departure_at', 'pg_temp.at(3, ''07:45'')',
  'p_latest_arrival_at', 'pg_temp.at(3, ''08:30'')', 'p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CST')))),
  'invalid_input quote_mismatch', 'a quote made for another departure never passes');
select is(pg_temp.try(jsonb_build_object('p_route_quote_id',
  quote_literal(pg_temp.quote('U-DRV', 'CST', p_departure => pg_temp.at(3, '07:30') + interval '1 second')))),
  'invalid_input quote_mismatch', 'one second apart is another departure');
select is(pg_temp.try(jsonb_build_object('p_route_quote_id',
  quote_literal(pg_temp.quote('U-DRV', 'CST', p_departure => pg_temp.at(3, '07:30') + interval '0.5 second')))),
  'ok', 'the same second is the same departure');
select is(pg_temp.try(jsonb_build_object('p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CST',
  p_departure => (pg_temp.at(3, '07:30') at time zone 'UTC') at time zone 'Asia/Beirut')))),
  'invalid_input quote_mismatch', 'the departure is an instant: the same wall time in another zone is another departure');
select is(pg_temp.try(jsonb_build_object('p_departure_at', 'pg_temp.at(3, ''07:45'')',
  'p_latest_arrival_at', 'pg_temp.at(3, ''08:30'')', 'p_campus_id', 'pg_temp.cid(''CSM'')',
  'p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CSM')))),
  'invalid_input quote_mismatch', 'whatever the campus');

-- 7. The pin's area (03 §4.2 step 4; 04 E11).
create temp table area as select
  pg_temp.call('U-DRV', pg_temp.pub(jsonb_build_object('p_pin_lng', '36.9', 'p_pin_lat', '34.0',
    'p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CST', p_lng => 36.9, p_lat => 34.0))))) as outside,
  pg_temp.call('U-DRV', pg_temp.pub(jsonb_build_object('p_pin_lng', '35.5635492', 'p_pin_lat', '33.8703638',
    'p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CST', p_lng => 35.5635492, p_lat => 33.8703638))))) as near,
  pg_temp.call('U-DRV', pg_temp.pub(jsonb_build_object('p_pin_lng', '36.3', 'p_pin_lat', '34.65',
    'p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CST', p_lng => 36.3, p_lat => 34.65))))) as far;
select is((select pg_temp.out(outside) from area), 'pin_out_of_area outside_lebanon', 'a pin outside Lebanon''s box');
select is((select pg_temp.out(near) from area), 'pin_out_of_area too_close', 'a pin under 1 km from the campus');
select is((select pg_temp.out(far) from area), 'pin_out_of_area too_far', 'a pin over 100 km from the campus');
select is((select array[(select array_agg(k order by k) from jsonb_object_keys(outside -> 'detail') as k),
    (select array_agg(k order by k) from jsonb_object_keys(near -> 'detail') as k),
    (select array_agg(k order by k) from jsonb_object_keys(far -> 'detail') as k)]::text from area),
  '{{field,rule},{field,rule},{field,rule}}', 'each area refusal''s detail is {field, rule} only: no coordinate (round 1)');
select is((select outside ->> 'state' || ' ' || (outside ->> 'hint') from area), 'PT400 errors.pin_out_of_area',
  'pin_out_of_area is a 400 with its key');

-- 8. Seats, the label and the note (03 §4.2 step 5; RU-SEAT).
select is(pg_temp.try('{"p_seats": "0"}'), 'invalid_input seats_1_to_4', 'seats 0 is refused');
select is(pg_temp.try('{"p_seats": "5"}'), 'invalid_input seats_1_to_4', 'seats 5 is refused');
select is(pg_temp.try('{"p_seats": "null"}'), 'invalid_input seats_1_to_4', 'no seats is refused');
select is(pg_temp.try('{"p_seats": "1"}'), 'ok', 'seats 1 is accepted');
select is(pg_temp.try('{"p_seats": "4"}'), 'ok', 'seats 4 is accepted');
select is(pg_temp.try(jsonb_build_object('p_notes', quote_literal(repeat('n', 300)))), 'ok', 'a 300-character note');
select is(pg_temp.try(jsonb_build_object('p_notes', quote_literal(repeat('n', 301)))), 'invalid_input max_length',
  'a 301-character note is refused');
select is(pg_temp.try(jsonb_build_object('p_pin_label', quote_literal(repeat('l', 81)))), 'invalid_input max_length',
  'an 81-character label is refused');
select is((select pg_temp.call('U-DRV', pg_temp.pub(jsonb_build_object('p_pin_label', 'E''  Jounieh\u0007 \u202Ehigh\nway caf e\u202A\u0301  ''',
    'p_notes', 'E''\n Cafe\u202A\u0301 \u2066at\u2069 the gate\u202E\n\n\n\n\nSee you\n\n''',
    'p_departure_at', 'pg_temp.at(5, ''07:30'')', 'p_latest_arrival_at', 'pg_temp.at(5, ''08:15'')')), true)
    #>> '{ok,trip_ids,0}')::uuid is not null, true, 'a label with spaces and a control character is accepted');
select is((select tr.home_label from public.trips as tr where tr.driver_id = pg_temp.uid('U-DRV')
  and tr.occurrence_date = (now() at time zone 'Asia/Beirut')::date + 5 and tr.direction = 'to_campus'), E'Jounieh highway caf \u00e9',
  'the label is stored trimmed, the control character, the bidi override and the line break stripped (08 §15.2)');
select is((select tr.notes from public.trips as tr where tr.driver_id = pg_temp.uid('U-DRV')
  and tr.occurrence_date = (now() at time zone 'Asia/Beirut')::date + 5 and tr.direction = 'to_campus'),
  E'Caf\u00e9 at the gate\n\n\nSee you',
  'the note: NFC, no bidi override or isolate, at most 3 line breaks, trimmed of spaces and line breaks (08 §15.2)');
-- U+2028 and U+2029 (line and paragraph separators) are line breaks too (round 2 of the cloud lane's review):
-- stripped from a one-line text, and counted with \n toward the cap of 3 in a note (08 §15.2).
select is(private.clean_text(E'Gate\u2028Call\u2029 me'), 'GateCall me',
  'a one-line text loses U+2028 and U+2029 like a line break (08 §15.2)');
select is(private.clean_text(E'Hi\u2028\u2028\n\u2029\u2029See', true), E'Hi\n\n\nSee',
  'a note turns U+2028 and U+2029 into line breaks, at most 3 in a row (08 §15.2)');
-- Review of Wed 9 Dec 2026: lines holding only spaces still count toward the cap, and the no-break and
-- ideographic spaces are trimmed like a space.
select is(private.clean_text(E'a\n \n \u00a0\n \n \nb', true), E'a\n\n\nb',
  'blank lines of spaces count toward the 3 line breaks (08 §15.2)');
select is(private.clean_text(E'\u00a0\u3000 Gate \u00a0'), 'Gate', 'a no-break or ideographic space is trimmed');
select is(private.clean_text(E'\u00a0'), null, 'a label of no-break spaces is empty');
select ok((select tr.notes is nfc normalized and tr.home_label is nfc normalized from public.trips as tr
  where tr.driver_id = pg_temp.uid('U-DRV') and tr.occurrence_date = (now() at time zone 'Asia/Beirut')::date + 5
    and tr.direction = 'to_campus'),
  'a stripped character between a letter and its accent leaves NFC text: the strip runs before NFC (round 2)');

-- 9. The horizon (03 §4.2 step 6; RU-HOR, DL-16). The window is widened for these, so the clock of the run
-- never matters, and the trips leave the campus (no promise to fit before 22:59).
select pg_temp.set('trip.local_time_window', '{"start": "00:00", "end": "23:59"}');
create temp table fq as select pg_temp.quote('U-DRV', 'CST', 'from_campus') as id;
create function pg_temp.from_at(p_dep text) returns jsonb
language sql as $$
  select jsonb_build_object('p_direction', '''from_campus''', 'p_departure_at', p_dep, 'p_latest_arrival_at', 'null',
    'p_route_quote_id', format('pg_temp.quote(''U-DRV'', ''CST'', ''from_campus'', p_departure => (%s)::timestamptz)', p_dep))
$$;
create temp table lead as select pg_temp.call('U-DRV', pg_temp.pub(pg_temp.from_at('now() + interval ''29 minutes'''))) as r;
select is((select pg_temp.out(r) from lead), 'horizon_exceeded min_lead', 'now + 29 min is refused (min_lead)');
select is((select row(r #>> '{detail,minutes}', (r #>> '{detail,earliest}')::timestamptz = now() + interval '30 minutes')::text
  from lead), '(30,t)', 'with the minutes and the earliest departure for the copy (05 M18)');
select is(pg_temp.try(pg_temp.from_at('now() + interval ''30 minutes''')), 'ok', 'now + 30 min, the lead itself, is accepted');
select is(pg_temp.try(pg_temp.from_at('now() + interval ''31 minutes''')), 'ok', 'now + 31 min is accepted');
select is(pg_temp.try(pg_temp.from_at('now() + interval ''7 days''')), 'ok', 'now + 7 days is accepted');
select is(pg_temp.try(pg_temp.from_at('now() + interval ''7 days 1 minute''')), 'horizon_exceeded horizon',
  'now + 7 days + 1 min is refused');
select is(pg_temp.try(pg_temp.from_at('now() + interval ''3 minutes''')), 'horizon_exceeded min_lead',
  'now + 3 min is refused in the standard profile');
-- 7 days is 168 hours, whatever the session's zone (round 1): across Beirut's 28 Mar 2027 change, 7 local days
-- would be 167 h.
set local timezone = 'Asia/Beirut';
select is(private.publish_horizon_end('2027-03-25 12:00+02'), '2027-03-25 12:00+02'::timestamptz + interval '168 hours',
  'the horizon is 168 h after now, across a DST change, in a Beirut session');
select isnt(private.publish_horizon_end('2027-03-25 12:00+02'), '2027-03-25 12:00+02'::timestamptz + interval '7 days',
  'not 7 local days (167 h there)');
set local timezone = 'UTC';
select pg_temp.set('profile', '"demo"');
select pg_temp.set('trip.publish_min_lead', '2');
select is(pg_temp.try(pg_temp.from_at('now() + interval ''3 minutes''')), 'ok',
  'now + 3 min is accepted with the demo lead of 2 min (T-TIME-4b)');
select pg_temp.set('trip.publish_min_lead', '30');
select pg_temp.set('profile', '"standard"');
select pg_temp.set('trip.local_time_window', '{"start": "05:00", "end": "22:59"}');

-- 10. The local window (03 §4.2 step 6, DL-6; RU-WIN, T-TIME-4).
select is(pg_temp.try(pg_temp.from_at('pg_temp.at(3, ''04:59'')')), 'invalid_input local_time_window', '04:59 is refused');
select is(pg_temp.try(pg_temp.from_at('pg_temp.at(3, ''05:00'')')), 'ok', '05:00 is accepted');
select is(pg_temp.try(pg_temp.from_at('pg_temp.at(3, ''22:59'')')), 'ok', '22:59 is accepted');
select is(pg_temp.try(pg_temp.from_at('pg_temp.at(3, ''23:00'')')), 'invalid_input local_time_window', '23:00 is refused');
select is(pg_temp.try('{"p_departure_at": "pg_temp.at(3, ''22:30'')", "p_latest_arrival_at": "pg_temp.at(3, ''23:30'')"}'),
  'invalid_input local_time_window', 'a promise after 22:59 is refused');
select is(pg_temp.try('{"p_departure_at": "pg_temp.at(3, ''22:30'')", "p_latest_arrival_at": "pg_temp.at(4, ''00:30'')"}'),
  'invalid_input local_time_window', 'a promise on the next local day is refused');

-- 11. The promise (03 §4.2 step 6; T-CAMP-7).
select is(pg_temp.try('{"p_latest_arrival_at": "pg_temp.at(3, ''07:52'')"}'), 'ok',
  'a promise of departure + the drive time is accepted (≥)');
create temp table promise as select pg_temp.call('U-DRV',
  pg_temp.pub('{"p_latest_arrival_at": "pg_temp.at(3, ''07:52'') - interval ''1 second''"}')) as r;
select is((select pg_temp.out(r) from promise), 'promise_impossible', 'one second less is promise_impossible');
select is((select row(r #>> '{detail,minutes}', (r #>> '{detail,earliest}')::timestamptz = pg_temp.at(3, '07:52'))::text
  from promise), '(22,t)', 'with the drive minutes and the earliest promise (05 M18)');
select is(pg_temp.try(jsonb_build_object('p_campus_id', 'pg_temp.cid(''CLN'')',
  'p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CLN', p_duration => 3600)))), 'promise_impossible',
  'the same pin and times are promise_impossible for a farther campus (T-CAMP-7)');
select is(pg_temp.try('{"p_latest_arrival_at": "pg_temp.at(3, ''10:30'')"}'), 'ok', 'a promise exactly 3 h after departure is accepted');
select is(pg_temp.try('{"p_departure_at": "pg_temp.at(3, ''22:30'')", "p_latest_arrival_at": "pg_temp.at(3, ''22:59'')"}'), 'ok',
  'a promise at 22:59 is accepted');
select pg_temp.set('trip.max_promise_span', '5');
select is(pg_temp.try('{"p_latest_arrival_at": "pg_temp.at(3, ''11:00'')"}'), 'invalid_input max_promise_span',
  'a staff span above 3 h is clamped to the table''s 3 h: no raw check_violation (round 1)');
select pg_temp.set('trip.max_promise_span', '3');
select is(pg_temp.try(jsonb_build_object('p_latest_arrival_at', 'pg_temp.at(3, ''07:30'') + interval ''30 seconds''',
  'p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CST', p_duration => 30)))), 'promise_impossible',
  'a quote under 60 s still needs a promise a minute after departure (the table''s floor; round 1)');
select is(pg_temp.try(jsonb_build_object('p_latest_arrival_at', 'pg_temp.at(3, ''07:31'')',
  'p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CST', p_duration => 30)))), 'ok', 'and takes one');
create temp table chk as select pg_temp.call('U-DRV', pg_temp.pub(jsonb_build_object(
  'p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CST', p_label => repeat('k', 121)))))) as r;
select is((select row(r ->> 'state', r ->> 'message', r #>> '{detail,field}', r #>> '{detail,rule}')::text from chk),
  '(PT400,invalid_input,trip,check)', 'a table CHECK fault is invalid_input, never the raw row (round 1)');
select is(pg_temp.try('{"p_latest_arrival_at": "pg_temp.at(3, ''10:31'')"}'), 'invalid_input max_promise_span',
  'a promise over 3 h after departure is refused');
select is(pg_temp.try('{"p_latest_arrival_at": "null"}'), 'invalid_input required', 'a to-campus trip needs a promise');
select is(pg_temp.try(jsonb_build_object('p_direction', '''from_campus''',
  'p_route_quote_id', quote_literal((select id from fq)))), 'invalid_input from_campus_has_no_promise',
  'a from-campus trip sends no promise');
select is(pg_temp.try('{"p_departure_at": "null"}'), 'invalid_input required', 'a one-off trip needs a departure');
create temp table from_trip as select pg_temp.call('U-DRV', pg_temp.pub(pg_temp.from_at('pg_temp.at(5, ''17:00'')')), true) as r;
select is((select string_agg(row(s.seq, s.kind, s.owner_id = pg_temp.uid('U-DRV'), s.label)::text, ' ' order by s.seq)
  from public.trip_stops as s where s.trip_id = (select (r #>> '{ok,trip_ids,0}')::uuid from from_trip)),
  '(0,origin,,"CST Mar Roukoz") (1,destination,t,Kaslik)', 'from the campus: CST first, the driver''s pin last');
select ok((select bool_and(case s.seq
      when 0 then st_distance(s.point, (select c.location from public.campuses as c where c.code = 'CST')) < 0.01
        and s.planned_eta_at = pg_temp.at(5, '17:00') and s.leg_distance_m is null
      else st_distance(s.point, st_setsrid(st_makepoint(35.6267, 33.9817), 4326)::geography) < 0.01
        and s.planned_eta_at = pg_temp.at(5, '17:22') and s.leg_distance_m = 20300 and s.leg_duration_s = 1320 end)
    from public.trip_stops as s where s.trip_id = (select (r #>> '{ok,trip_ids,0}')::uuid from from_trip)),
  'its points (the campus, then the pin), ETAs and the leg on the driver''s stop (round 1)');
select is((select row(tr.latest_arrival_at, tr.planned_arrival_at = pg_temp.at(5, '17:22'),
    tr.window_end_at = pg_temp.at(5, '17:52'))::text from public.trips as tr
  where tr.id = (select (r #>> '{ok,trip_ids,0}')::uuid from from_trip)), '(,t,t)',
  'no promise; the window ends at the planned arrival + 30 min');

-- 12. The driver's own overlap (03 §4.2 step 8, §1.3; DL-18). T1 is tomorrow 07:30, planned at CST 07:52, its
-- window (the exclusion's) 07:30 to 08:25. Step 8 pads the new trip, never T1 again (review of Wed 9 Dec 2026:
-- T1's stored window already holds its 30 min, so the gap needed depended on which trip was published first).
create temp table clash as select pg_temp.call('U-DRV',
  pg_temp.pub('{"p_departure_at": "pg_temp.at(1, ''08:21'')", "p_latest_arrival_at": "pg_temp.at(1, ''09:30'')"}')) as r;
select is((select pg_temp.out(r) from clash), 'booking_conflict', 'a trip whose [departure − 30, arrival + 30] meets T1''s drive');
select is((select row(r ->> 'state', r #>> '{detail,trip_id}', (r #>> '{detail,departure_at}')::timestamptz = pg_temp.at(1, '07:30'))::text
  from clash), '(PT409,a2800000-0000-4000-8000-000000000001,t)', 'a 409 naming the trip it meets and its departure');
select is((select r #>> '{detail,clash}' from clash), 'drive', 'and saying the other trip is one the caller drives');
select is(pg_temp.try('{"p_departure_at": "pg_temp.at(1, ''08:24'')", "p_latest_arrival_at": "pg_temp.at(1, ''09:30'')"}'),
  'booking_conflict', 'a trip leaving inside T1''s window (its promise + 30 min) is refused, by the exclusion');
select is(pg_temp.try('{"p_departure_at": "pg_temp.at(1, ''08:25'')", "p_latest_arrival_at": "pg_temp.at(1, ''09:30'')"}'), 'ok',
  'a trip leaving 30 min after T1''s promise is accepted: the windows touch, they do not overlap (round 1)');
select is(pg_temp.try('{"p_departure_at": "pg_temp.at(1, ''08:26'')", "p_latest_arrival_at": "pg_temp.at(1, ''09:30'')"}'), 'ok',
  'a trip 31 min after T1''s promise is accepted');
select is(pg_temp.try('{"p_departure_at": "pg_temp.at(2, ''07:40'')", "p_latest_arrival_at": "pg_temp.at(2, ''08:20'')"}'),
  'booking_conflict', 'T2 at CSM blocks a CST trip at the same time (one driver, every campus)');
create temp table excl as select pg_temp.call('U-DRV',
  pg_temp.pub('{"p_departure_at": "pg_temp.at(1, ''06:00'')", "p_latest_arrival_at": "pg_temp.at(1, ''07:05'')"}')) as r;
select is((select pg_temp.out(r) from excl), 'booking_conflict',
  'a promise window that meets T1 only through the exclusion (23P01) is booking_conflict too');
select is((select row(r ->> 'state', r #>> '{detail,trip_id}', (r #>> '{detail,departure_at}')::timestamptz = pg_temp.at(1, '07:30'))::text
  from excl), '(PT409,a2800000-0000-4000-8000-000000000001,t)', 'naming T1 and its departure as well (round 1)');
select is((select r #>> '{detail,clash}' from excl), 'drive', 'the exclusion''s answer is a drive too');
update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.try('{"p_departure_at": "pg_temp.at(2, ''07:40'')", "p_latest_arrival_at": "pg_temp.at(2, ''08:20'')"}'),
  'ok', 'a cancelled trip holds no window');
-- The same pair in the other order (review of Wed 9 Dec 2026): with T1 gone, the 08:25 trip is published (kept)
-- first, and a copy of T1 published after it meets the same 30 min, no more.
update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
create temp table later as select pg_temp.call('U-DRV',
  pg_temp.pub('{"p_departure_at": "pg_temp.at(1, ''08:25'')", "p_latest_arrival_at": "pg_temp.at(1, ''09:30'')"}'), true) as r;
select is((select pg_temp.out(r) from later), 'ok', 'with T1 cancelled, the 08:25 trip is published first');
select is(pg_temp.try('{"p_departure_at": "pg_temp.at(1, ''07:31'')", "p_latest_arrival_at": "pg_temp.at(1, ''07:56'')"}'),
  'booking_conflict', 'T1''s copy one minute later, published second, is refused by the exclusion, as 08:24 was');
select is(pg_temp.try('{"p_departure_at": "pg_temp.at(1, ''07:30'')", "p_latest_arrival_at": "pg_temp.at(1, ''07:55'')"}'), 'ok',
  'and at 07:30 it is accepted, as the 08:25 trip was after T1');

-- 13. A repeat takes no one-off time (03 §4.2 step 6; the series itself is 55-publish-repeat), and X1, X3, X7 are not built yet (step 10).
select is(pg_temp.try('{"p_repeat": "''{\"weekdays\": [1]}''"}'), 'invalid_input not_with_repeat', 'a weekly repeat comes with no one-off time');
select is(pg_temp.try('{"p_vehicle_id": "gen_random_uuid()"}'), 'invalid_input not_available', 'a car waits for X1');
select is(pg_temp.try('{"p_price_mode": "''free''"}'), 'invalid_input not_available', 'a price mode waits for X3');
select is(pg_temp.try('{"p_price_mode": "''auto''"}'), 'ok', 'auto, the default, is accepted');
select is(pg_temp.try('{"p_price_cap_minor": "500"}'), 'invalid_input not_available', 'a price cap waits for X3');
select is(pg_temp.try('{"p_instant_booking": "true"}'), 'invalid_input not_available', 'instant booking waits for X7');

-- 14. The live-location consent (03 §4.2 step 11, T-START-2's publish part; the student, Sat 28 Nov 2026).
insert into public.attestations (user_id, kind, text_version, valid_until)
values (pg_temp.uid('U-UNR'), 'driver_licence_insurance', 'driver_licence_insurance@v1', now() + interval '12 months');
select is(pg_temp.try(jsonb_build_object('p_route_quote_id', quote_literal(pg_temp.quote('U-UNR', 'CST'))), 'U-UNR'),
  'live_consent_required', 'a driver who never granted the live-location consent: to the campus');
create temp table lc as select pg_temp.call('U-UNR', pg_temp.pub(jsonb_build_object('p_direction', '''from_campus''',
  'p_latest_arrival_at', 'null', 'p_route_quote_id', quote_literal(pg_temp.quote('U-UNR', 'CST', 'from_campus'))))) as r;
select is((select pg_temp.out(r) from lc), 'live_consent_required', 'and from the campus');
select is((select row(r ->> 'state', r ->> 'hint', r #>> '{detail,purpose}')::text from lc),
  '(PT409,errors.live_consent_required,live_location)', 'a 409 with its key and the purpose');
select is(pg_temp.out(pg_temp.call('U-DRV', 'select public.record_consent(''live_location'', ''live_location@v2'', ''withdraw'')', true)),
  'ok', 'U-DRV withdraws the live-location consent');
select is(pg_temp.try(), 'live_consent_required', 'after a withdrawal, publishing is refused');
insert into public.consents (user_id, purpose, action, text_version, source)
values (pg_temp.uid('U-DRV'), 'live_location', 'grant', 'live_location@v1', 'app');
select is(pg_temp.try(), 'live_consent_required', 'a grant of an older text is not the current consent');
select is(pg_temp.out(pg_temp.call('U-DRV', 'select public.record_consent(''live_location'', ''live_location@v2'', ''grant'')', true)),
  'ok', 'U-DRV grants the current text again');
select is(pg_temp.try(), 'ok', 'and may publish again');
select is((select row(private.has_consent(pg_temp.uid('U-DRV'), 'live_location', 'live_location@v2'),
    private.has_consent(pg_temp.uid('U-DRV'), 'live_location', 'live_location@v1'),
    private.has_consent(pg_temp.uid('U-DRV'), 'live_location', null),
    private.has_consent(pg_temp.uid('U-UNR'), 'live_location', 'live_location@v2'))::text),
  '(t,f,f,f)', 'has_consent: the latest row grants that exact version; a null version is never consented');

-- 15. The daily limit (03 §4.2 step 9; limits.trips_per_day): one counter a Beirut day for every campus; a
-- refusal after the hit (step 10) and a replay leave it as it was (round 1).
create function pg_temp.hits() returns text
language sql stable as $$
  select coalesce(string_agg(row(c.hits, c.window_start = ((now() at time zone 'Asia/Beirut')::date)::timestamp
    at time zone 'Asia/Beirut')::text, ' '), 'none')
  from private.rate_limit_counters as c where c.subject = pg_temp.uid('U-DRV')::text and c.action like 'publish_trip@%'
$$;
delete from private.rate_limit_counters where subject = pg_temp.uid('U-DRV')::text;
select pg_temp.set('limits.trips_per_day', '2');
-- One quote for the first publish and its replay: the quote id is part of the idempotency key.
create temp table q6 as select pg_temp.quote('U-DRV', 'CST', p_departure => pg_temp.at(6, '07:30')) as id;
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.pub(('{"p_departure_at": "pg_temp.at(6, ''07:30'')", '
  || '"p_latest_arrival_at": "pg_temp.at(6, ''08:15'')", "p_client_request_id": "''c2800000-0000-4000-8000-000000000006''"}')::jsonb
  || jsonb_build_object('p_route_quote_id', quote_literal((select id from q6)))), true)),
  'ok', 'the first publish of the day');
select is(pg_temp.hits(), '(1,t)', 'one hit, in the window that starts at Beirut midnight');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.pub('{"p_price_mode": "''free''"}'), true)), 'invalid_input not_available',
  'a call refused after the hit (step 10)');
select is(pg_temp.hits(), '(1,t)', 'leaves the counter as it was');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.pub(('{"p_departure_at": "pg_temp.at(6, ''07:30'')", '
  || '"p_latest_arrival_at": "pg_temp.at(6, ''08:15'')", "p_client_request_id": "''c2800000-0000-4000-8000-000000000006''"}')::jsonb
  || jsonb_build_object('p_route_quote_id', quote_literal((select id from q6)))), true)),
  'ok', 'a replay of the first');
select is(pg_temp.hits(), '(1,t)', 'is not counted');
select is(pg_temp.out(pg_temp.call('U-DRV', pg_temp.pub(('{"p_departure_at": "pg_temp.at(6, ''12:30'')", '
  || '"p_latest_arrival_at": "pg_temp.at(6, ''13:15'')"}')::jsonb), true)), 'ok', 'the second publish of the day');
select is(pg_temp.hits(), '(2,t)', 'two hits');
select is(pg_temp.try(jsonb_build_object('p_campus_id', 'pg_temp.cid(''CSM'')', 'p_departure_at', 'pg_temp.at(6, ''17:30'')',
  'p_latest_arrival_at', 'pg_temp.at(6, ''18:15'')', 'p_route_quote_id', quote_literal(pg_temp.quote('U-DRV', 'CSM', p_departure => pg_temp.at(6, '17:30'))))),
  'rate_limited', 'the third in the Beirut day is rate_limited, at another campus too (every campus together)');

select * from finish();
rollback;
