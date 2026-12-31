-- B30, get_home (05 M11 Reads, S0-86, S0-87; 02 §7.1's person fields and S0-58's pickup times; DM-7): Home's read.
-- The caller's first name, the next occurrence within 7 days (a trip they drive or a seat they hold, still to run
-- or running), and the counts of what waits for them: requests to answer on their trips, invites to answer, and
-- edits of a booked trip they have not seen. Who may call it is the generated matrix
-- (supabase/tests/rpc/get_home.test.sql); this file proves the rules. Fictitious people and public corners only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(31);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs get_home as a persona after p_setup and returns {"ok": result} or {state, message}; always rolled back.
create function pg_temp.home(p_code text, p_setup text default null) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    if p_setup is not null then
      execute p_setup;
    end if;
    perform tests.authenticate_as(p_code);
    v := public.get_home();
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb -> 'ok';
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
      v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- The next occurrence as "side:trip" with the trip's last two characters, or '-'.
create function pg_temp.next(p jsonb) returns text
language sql immutable as $$
  select coalesce((p -> 'next_occurrence' ->> 'side') || ':' || right(p -> 'next_occurrence' ->> 'trip_id', 2),
    coalesce(p ->> 'message', '-'))
$$;

-- Moves trips (by an id pattern) in time, every time of theirs together, so the promise's span holds.
create function pg_temp.shift(p_like text, p_by interval, p_extra text default '') returns text
language sql immutable as $$
  select format($s$update public.trips set departure_at = departure_at + %L::interval,
      latest_arrival_at = latest_arrival_at + %L::interval, planned_arrival_at = planned_arrival_at + %L::interval,
      window_end_at = window_end_at + %L::interval %s where id::text like %L$s$,
    p_by, p_by, p_by, p_by, p_extra, p_like)
$$;

-- An invite from U-DRV to U-INV on T2, pending, from a public corner.
create function pg_temp.invite(p_expires interval) returns text
language sql stable as $$
  -- From R1's pin (B32 part 3a: a pending invite comes from a pin).
  select format($s$insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_point,
      pickup_label, status, expires_at) values ('invite', 'a2800000-0000-4000-8000-000000000002', %L, %L,
      'occurrence', 'a3200000-0000-4000-8000-000000000001', 'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit',
      'pending', now() + %L::interval)$s$,
    pg_temp.uid('U-INV'), pg_temp.uid('U-DRV'), p_expires)
$$;

-- 1. The shape: three keys, four counts, and the first name.
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.home('U-DRV')) as k),
  array['attention', 'first_name', 'next_occurrence'], 'the first name, the next occurrence and the attention counts');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.home('U-DRV') -> 'attention') as k),
  array['invites', 'requests_to_answer', 'trip_changes'], 'the counts this build has (05 M11; S0-87)');
select is(pg_temp.home('U-DRV') ->> 'first_name', 'Karim', 'the caller''s own first name');

-- 2. The driver: T1 then T2 ahead; RQ1 pending on T1.
select is(pg_temp.next(pg_temp.home('U-DRV')), 'driving:01', 'the next occurrence is the soonest trip ahead');
select is(pg_temp.home('U-DRV') -> 'next_occurrence' ->> 'pending_requests', '1',
  'a driving occurrence is My trips'' row: its pending requests, passengers and seats');
select is(pg_temp.home('U-DRV') -> 'attention',
  '{"requests_to_answer": 1, "invites": 0, "trip_changes": 0}'::jsonb, 'RQ1 waits for the driver');
select is(pg_temp.home('U-DRV', format(
    $s$insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label,
       status, expires_at) values ('request', 'a2800000-0000-4000-8000-000000000002', %L, %L, 'occurrence',
       'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'pending', now() + interval '1 hour')$s$,
    pg_temp.uid('U-BLK'), pg_temp.uid('U-DRV'))) -> 'attention' ->> 'requests_to_answer', '1',
  'a request across a block is not counted, as the Requests tab (DM-7)');
select is(pg_temp.home('U-DRV',
    $s$update public.ride_requests set expires_at = now() - interval '1 minute' where id = 'a3100000-0000-4000-8000-000000000001'$s$)
    -> 'attention' ->> 'requests_to_answer', '0', 'an expired request no longer waits (#202)');
select is(pg_temp.next(pg_temp.home('U-DRV',
    $s$update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001'$s$)),
  'driving:02', 'a cancelled trip is not the next occurrence');
select is(pg_temp.next(pg_temp.home('U-DRV', pg_temp.shift('a2800000-0000-4000-8000-000000000001',
    (select now() - interval '30 minutes' - departure_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001'),
    $s$, status = 'in_progress'$s$))),
  'driving:01', 'a trip under way stays the next occurrence');
select is(pg_temp.next(pg_temp.home('U-DRV', pg_temp.shift('a2800000-0000-4000-8000-000000000001',
    (select now() - interval '30 minutes' - departure_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001')))),
  'driving:02', 'a trip still scheduled whose departure has passed is not');
select is(pg_temp.next(pg_temp.home('U-DRV', pg_temp.shift('a2800000-%', interval '8 days'))),
  '-', 'nothing within 7 days: no next occurrence');

select is(pg_temp.home('U-DRV',
    $s$update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001'$s$)
    -> 'attention' ->> 'requests_to_answer', '0', 'a request on a cancelled trip no longer waits');
select is(pg_temp.next(pg_temp.home('U-DRV', pg_temp.shift('a2800000-0000-4000-8000-000000000001',
    (select now() - interval '10 minutes' - departure_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001'),
    $s$, status = 'boarding'$s$))), 'driving:01', 'a trip boarding stays the next occurrence');
-- get_home reads My trips' rows by these keys: a change of their shape fails here first.
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.home('U-DRV') -> 'next_occurrence') as k
    where k in ('departs_at', 'side', 'status', 'trip_id', 'trip_status')),
  array['departs_at', 'side', 'status', 'trip_id', 'trip_status'], 'the row keys get_home reads are there');

-- 3. The passenger: U-ACC's seat B1 on T1.
select is(pg_temp.next(pg_temp.home('U-ACC')), 'riding:01', 'a held seat is the next occurrence');
select is(pg_temp.home('U-ACC') -> 'next_occurrence' -> 'driver',
  jsonb_build_object('id', pg_temp.uid('U-DRV'), 'first_name', 'Karim', 'last_name', 'Haddad', 'verified', false, 'has_photo', false),
  'the driver by full name and the verified boolean (02 §7.1)');
select is((select concat_ws(' ', (h -> 'next_occurrence' ->> 'pickup_eta_at')::timestamptz = s.planned_eta_at,
      (h -> 'next_occurrence' ->> 'promised_pickup_at')::timestamptz = s.promised_at)
    from pg_temp.home('U-ACC') as h, public.trip_stops as s
    where s.booking_id = 'a3300000-0000-4000-8000-000000000001'),
  't t', 'the pickup''s planned and promised times, for the range (S0-58)');
select is((select count(*)::int from jsonb_object_keys(pg_temp.home('U-ACC') -> 'next_occurrence') as k
    where k like '%point%' or k like '%pin%' or k like '%label%'), 0, 'never a place');
select is(pg_temp.home('U-ACC',
    $s$update public.trips set edit_seq = edit_seq + 1 where id = 'a2800000-0000-4000-8000-000000000001'$s$)
    -> 'attention' ->> 'trip_changes', '1', 'an edit of a booked trip the passenger has not seen waits for them');
select is(pg_temp.next(pg_temp.home('U-ACC', pg_temp.shift('a2800000-0000-4000-8000-000000000001',
    (select now() - interval '30 minutes' - departure_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001'),
    $s$, status = 'in_progress'$s$) || $u$; update public.bookings set status = 'boarded'
       where id = 'a3300000-0000-4000-8000-000000000001'$u$)), 'riding:01',
  'a boarded seat on a trip under way stays the next occurrence');
select is(pg_temp.next(pg_temp.home('U-ACC',
    $s$update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
       where id = 'a3300000-0000-4000-8000-000000000001'$s$)),
  '-', 'a cancelled seat is not the next occurrence');
select is(pg_temp.home('U-ACC') -> 'attention',
  '{"requests_to_answer": 0, "invites": 0, "trip_changes": 0}'::jsonb, 'nothing waits for U-ACC');

-- 4. Invites to answer (B32 sends them; the count reads them already).
select is(pg_temp.home('U-INV', pg_temp.invite('2 hours')) -> 'attention' ->> 'invites', '1',
  'a pending invite waits for the invited member');
select is(pg_temp.home('U-INV', pg_temp.invite('-1 minute')) -> 'attention' ->> 'invites', '0',
  'an expired invite does not');

select is(pg_temp.home('U-INV', pg_temp.invite('2 hours') || format(
    $s$; insert into public.blocks (blocker_id, blocked_id) values (%L, %L)$s$, pg_temp.uid('U-INV'),
    pg_temp.uid('U-DRV'))) -> 'attention' ->> 'invites', '0', 'an invite across a block is not counted (DM-7)');

-- 5. Blocks and strangers.
select is(pg_temp.next(pg_temp.home('U-BLK')), '-', 'across a block a seat is left out, as bookings_select (DM-7)');
select is(pg_temp.home('U-UNR') - 'first_name',
  '{"next_occurrence": null, "attention": {"requests_to_answer": 0, "invites": 0, "trip_changes": 0}}'::jsonb,
  'a stranger sees none of it');
select is(pg_temp.home('U-SUS') ->> 'message', 'account_inactive', 'a suspended member is refused');
select is(pg_temp.home('U-BAN') ->> 'message', 'account_inactive', 'a banned member is refused');
select is(pg_temp.home('U-NEW') ->> 'message', 'account_inactive', 'a member still in first run is refused');

select * from finish();
rollback;
