-- B32 part 3a, B2 (design 02 §12.2, 03 §4.4, 05 M28's "Invited" row; 08 V-3, §9.1): search_passenger_requests keeps a
-- pin the caller already invited from this trip in the list, flagged `invited`, so the driver's board shows it as
-- "Invited" instead of losing the row. The flag is the caller's own pending invite from that very pin on that very
-- trip and nothing else: another driver, another pin of the same member, a withdrawn or accepted invite never flag.
-- Every other filter still wins over a pending invite (a blocked or inactive member, a live seat, a pin that does not
-- accept invites). Fictitious people and public corners only; everything rolls back.
-- covers: public.search_passenger_requests
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(22);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- The search as p_code on p_trip, rolled back: the rows, or {state, message}.
create function pg_temp.search(p_code text, p_trip uuid) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  begin
    perform tests.authenticate_as(p_code);
    select public.search_passenger_requests(p_trip) into v;
  exception when others then
    v := jsonb_build_object('state', sqlstate, 'message', sqlerrm);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create temp table k (name text primary key, v uuid) on commit drop;
grant all on k to public;
insert into k values ('t1', 'a2800000-0000-4000-8000-000000000001'), ('t9', 'a2800000-0000-4000-8000-0000000000e9'), ('t8', 'a2800000-0000-4000-8000-0000000000e8'),
  ('r1b', 'a3200000-0000-4000-8000-0000000000b1'),
  ('r1', 'a3200000-0000-4000-8000-000000000001'), ('r2', 'a3200000-0000-4000-8000-000000000002'),
  ('r3', 'a3200000-0000-4000-8000-000000000003'), ('iv1', 'a3100000-0000-4000-8000-000000000002');
create function pg_temp.k(p text) returns uuid language sql stable as $$ select v from k where name = p $$;

-- U-DRV's invite to U-INV on T1 from R1 (02 §12.1's IV1; no point, R1's area locality as its label), in a status.
create function pg_temp.mk_invite(p_status text default 'pending') returns void
language plpgsql as $$
declare
  v_booking uuid;
begin
  delete from public.ride_requests where id = 'a3100000-0000-4000-8000-000000000002';
  delete from public.bookings where passenger_id = pg_temp.uid('U-INV') and trip_id = pg_temp.k('t1');
  if p_status = 'accepted' then
    -- An accepted invite carries its booking (ride_requests_booking_chk): a confirmed seat for the member on T1.
    insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
      confirmed_at, edit_seq_seen)
    select t.id, pg_temp.uid('U-INV'), t.driver_id, 'confirmed', 'Zouk Mikael highway bridge', t.departure_at,
      t.window_end_at, now(), t.edit_seq
    from public.trips as t where t.id = pg_temp.k('t1') returning id into v_booking;
  end if;
  insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, passenger_request_id,
    pickup_point, pickup_label, status, expires_at, decided_at, booking_id)
  select 'a3100000-0000-4000-8000-000000000002', 'invite', t.id, p.passenger_id, t.driver_id, 'occurrence', p.id, null,
    coalesce(private.point_area(p.pin) ->> 'locality', '—'), p_status::public.ride_request_status,
    least(t.departure_at - interval '15 minutes', now() + interval '12 hours', p.expires_at),
    case when p_status = 'pending' then null else now() end, v_booking
  from public.trips as t join public.passenger_requests as p on p.id = 'a3200000-0000-4000-8000-000000000001'
  where t.id = 'a2800000-0000-4000-8000-000000000001';
end;
$$;

-- The flag of each pin the caller finds on p_trip: {pin id: invited}.
create function pg_temp.flags(p_code text, p_trip uuid) returns jsonb
language sql as $$
  select coalesce(jsonb_object_agg(e ->> 'passenger_request_id', e -> 'invited'), '{}'::jsonb)
  from jsonb_array_elements(pg_temp.search(p_code, p_trip)) as x (e)
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- No invite yet: both pins are listed, and every row says invited = false (a real boolean, never absent).
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')),
  jsonb_build_object(pg_temp.k('r1'), false, pg_temp.k('r2'), false), 'without an invite R1 and R2 are listed, not invited');
select is(jsonb_typeof(pg_temp.search('U-DRV', pg_temp.k('t1')) #> '{0,invited}'), 'boolean', 'invited is a boolean');

-- IV1, pending: R1 stays in the list, flagged; R2 is not.
select pg_temp.mk_invite('pending');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')),
  jsonb_build_object(pg_temp.k('r1'), true, pg_temp.k('r2'), false), 'with IV1 pending R1 is listed and invited, R2 is not');
select is(jsonb_array_length(pg_temp.search('U-DRV', pg_temp.k('t1'))), 2, 'the list has both rows (the invited one is not dropped)');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.search('U-DRV', pg_temp.k('t1')) #> '{0}') as k),
  array['area', 'est_detour_s', 'invited', 'needed_at', 'note', 'passenger', 'passenger_request_id', 'time_delta_s', 'time_kind'],
  'the row gains one key, invited, and still carries no pin, no label and no id of the person');

-- The flag follows the invite: a withdrawn, declined or expired invite does not flag; an accepted one hides the pin.
select pg_temp.mk_invite('withdrawn');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')),
  jsonb_build_object(pg_temp.k('r1'), false, pg_temp.k('r2'), false), 'a withdrawn invite: R1 is listed again, not invited');
select pg_temp.mk_invite('declined');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')),
  jsonb_build_object(pg_temp.k('r1'), false, pg_temp.k('r2'), false), 'a declined invite: not invited');
select pg_temp.mk_invite('expired');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')),
  jsonb_build_object(pg_temp.k('r1'), false, pg_temp.k('r2'), false), 'an expired invite: not invited');
select pg_temp.mk_invite('accepted');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')), jsonb_build_object(pg_temp.k('r2'), false),
  'an accepted invite: R1 is no longer listed (the member holds a seat on the trip)');

-- Every other filter still wins over a pending invite.
select pg_temp.mk_invite('pending');
update public.profile_private set accept_invites = false where user_id = pg_temp.uid('U-INV');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')), jsonb_build_object(pg_temp.k('r2'), false),
  'the member stopped accepting invites (08 §9.1): R1 is gone although the invite is pending');
update public.profile_private set accept_invites = true where user_id = pg_temp.uid('U-INV');

insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-INV'), pg_temp.uid('U-DRV'));
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')), jsonb_build_object(pg_temp.k('r2'), false),
  'the member blocked the driver (V-5): R1 is gone although the invite is pending');
delete from public.blocks where blocker_id = pg_temp.uid('U-INV') and blocked_id = pg_temp.uid('U-DRV');

update public.passenger_requests set status = 'cancelled' where id = pg_temp.k('r1');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')), jsonb_build_object(pg_temp.k('r2'), false),
  'the pin is no longer open: R1 is gone');
update public.passenger_requests set status = 'open' where id = pg_temp.k('r1');

update public.passenger_requests set expires_at = now() - interval '1 second' where id = pg_temp.k('r1');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')), jsonb_build_object(pg_temp.k('r2'), false),
  'the pin is past its expiry: R1 is gone');
update public.passenger_requests set expires_at = needed_at - interval '15 minutes' where id = pg_temp.k('r1');

insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, pg_temp.uid('U-INV'), t.driver_id, 'confirmed', 'Zouk Mikael highway bridge', t.departure_at, t.window_end_at,
  now(), t.edit_seq
from public.trips as t where t.id = pg_temp.k('t1');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')), jsonb_build_object(pg_temp.k('r2'), false),
  'the member holds a live seat on T1 (a stale invite beside it): R1 is gone');
delete from public.bookings where passenger_id = pg_temp.uid('U-INV') and trip_id = pg_temp.k('t1');

-- The flag is the caller's own: another driver with a trip along the same pins sees R1 not invited, and U-DRV's
-- own board is unchanged by that search.
create temp table tt on commit drop as select * from public.trips where false;
grant all on tt to public;
create function pg_temp.copy_trip(p_id uuid, p_driver text, p_shift interval default interval '0') returns void
language plpgsql as $$
declare
  v_cols text := (select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position)
    from information_schema.columns as c where c.table_schema = 'public' and c.table_name = 'trips'
      and c.is_generated = 'NEVER');
begin
  delete from tt;
  insert into tt select * from public.trips where id = 'a2800000-0000-4000-8000-000000000001';
  update tt set id = p_id, driver_id = pg_temp.uid(p_driver), seats_booked = 0, route_version = 1, edit_seq = 1,
    departure_at = departure_at + p_shift, latest_arrival_at = latest_arrival_at + p_shift,
    planned_arrival_at = planned_arrival_at + p_shift, window_end_at = window_end_at + p_shift;
  execute format('insert into public.trips (%s) select %s from tt', v_cols, v_cols);
end;
$$;
select pg_temp.copy_trip(pg_temp.k('t9'), 'U-ACC');
select is(pg_temp.flags('U-ACC', pg_temp.k('t9')), jsonb_build_object(pg_temp.k('r1'), false, pg_temp.k('r2'), false, pg_temp.k('r3'), false),
  'another driver on a copy of the route (U-ACC blocked nobody, so R3 too): every pin listed, none invited');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')), jsonb_build_object(pg_temp.k('r1'), true, pg_temp.k('r2'), false),
  'U-DRV''s own board is unchanged by the other driver''s search');

-- A second pending invite from another pin of the same member never makes R1 look invited, and a pending invite of
-- another driver on another trip does not either: flag only where trip, pin and driver all match.
update public.ride_requests set passenger_request_id = pg_temp.k('r2'), passenger_id = pg_temp.uid('U-PIN')
where id = pg_temp.k('iv1');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')), jsonb_build_object(pg_temp.k('r1'), false, pg_temp.k('r2'), true),
  'the invite re-pointed at R2 (U-PIN): R2 is invited, R1 is not');

-- The exception is one pin and one link only (Opus round 1, proven by mutants that survived the first set).
-- A second open pin of the same member (the same need): U-DRV invited from R1, so R1b stays hidden.
insert into public.passenger_requests select (jsonb_populate_record(p, jsonb_build_object('id', pg_temp.k('r1b')))).*
from public.passenger_requests as p where p.id = pg_temp.k('r1');
select pg_temp.mk_invite('pending');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')) ? pg_temp.k('r1b')::text, false,
  'another open pin of the same member is not listed beside the invite from R1');
delete from public.passenger_requests where id = pg_temp.k('r1b');
-- An accepted invite whose seat was cancelled afterwards (the request row stays accepted): R1 stays hidden, the
-- exception is for a pending invite only.
select pg_temp.mk_invite('accepted');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
where passenger_id = pg_temp.uid('U-INV') and trip_id = pg_temp.k('t1');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')) ? pg_temp.k('r1')::text, false,
  'an accepted invite whose seat was cancelled: R1 is still not listed');
-- U-DRV's pending invite from R1 on another trip of its own (six hours later) does not flag R1 on T1.
select pg_temp.mk_invite('pending');
select pg_temp.copy_trip(pg_temp.k('t8'), 'U-DRV', interval '6 hours');
update public.ride_requests set trip_id = pg_temp.k('t8') where id = pg_temp.k('iv1');
select is(pg_temp.flags('U-DRV', pg_temp.k('t1')) -> pg_temp.k('r1')::text, 'false'::jsonb,
  'a pending invite from R1 on another trip of the same driver does not flag R1 on T1');

-- Not a driver of the trip, and an unknown trip: the answers are unchanged (not_found, the same for both).
select is(pg_temp.search('U-ACC', pg_temp.k('t1')) ->> 'message', 'not_found', 'another driver''s trip: not_found');
select is(pg_temp.search('U-DRV', gen_random_uuid()) ->> 'message', 'not_found', 'an unknown trip: not_found');

select * from finish();
rollback;
