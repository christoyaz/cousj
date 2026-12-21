-- B32 part 3b (design 03 §3.4 RQ-2, RQ-4, PR-2, DL-13, §3.20, §4.5; 02 §6.4.1, §6.4.3; 08 V-3 as amended by S0-96,
-- AC-04): the passenger accepts an invite. Accept books the seat on a fresh invite quote the passenger asked for,
-- gives the invite the pin's point and label (the exact point reaches the driver only now), marks the pin matched
-- and closes the passenger's other invites. Fictitious people and public corners only; everything rolls back.
-- covers: public.accept_ride_request
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(36);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs p_sql as a persona, then (as the owner) the probe query, whose single jsonb value is returned with the
-- result: {"ok": result, "probe": …} or {state, message, detail}. Rolled back unless p_keep.
create function pg_temp.call(p_code text, p_sql text, p_probe text default 'select null::jsonb',
  p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    execute p_probe into v_probe;
    v := jsonb_build_object('ok', v, 'probe', v_probe);
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- The outcome in one word: the returned status or outcome, or the error's code.
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then coalesce(p #>> '{ok,status}', p #>> '{ok,outcome}') else p ->> 'message' end
$$;

-- U-PIN's fresh invite quote for R2 on T1, as the passenger's own trip-quote call stores it (part 4): QI2's stops, the
-- passenger as asker, with the given detour, promise and route version.
create function pg_temp.pq(p_detour_s integer default 90, p_breaks boolean default false,
  p_asker text default 'U-PIN') returns uuid
language plpgsql as $$
declare
  v private.route_quotes;
begin
  select * into v from private.route_quotes as q where q.id = 'a1500000-0000-4000-8000-000000000003';
  v.id := gen_random_uuid();
  v.requested_by := pg_temp.uid(p_asker);
  v.detour_s := p_detour_s;
  v.breaks_promise := p_breaks;
  v.late_by_s := case when p_breaks then 240 end;
  insert into private.route_quotes select v.*;
  return v.id;
end;
$$;

create temp table k (name text primary key, v uuid) on commit drop;
grant all on k to public;
insert into k values ('t1', 'a2800000-0000-4000-8000-000000000001'), ('t2', 'a2800000-0000-4000-8000-000000000002'),
  ('r2', 'a3200000-0000-4000-8000-000000000002'), ('qi2', 'a1500000-0000-4000-8000-000000000003');
create function pg_temp.k(p text) returns uuid language sql stable as $$ select v from k where name = p $$;

-- IA: U-DRV's invite to U-PIN on T1 from R2, made by create_invite on QI2 (90 s of detour, the promise kept), kept.
create temp table res (v jsonb) on commit drop;
insert into res select pg_temp.call('U-DRV', format('select public.create_invite(%L, %L, null, %L, false)',
  pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('qi2')), 'select null::jsonb', true);
insert into k select 'ia', (v #>> '{ok,request_id}')::uuid from res;
select ok(pg_temp.k('ia') is not null, 'IA is U-DRV''s pending invite to U-PIN on T1');

create function pg_temp.accept(p_code text, p_quote uuid, p_key uuid default null, p_ack boolean default false,
  p_probe text default 'select null::jsonb', p_invite text default 'ia') returns jsonb
language sql as $$
  select pg_temp.call(p_code, format('select public.accept_ride_request(%L, %L, %L, %L)', pg_temp.k(p_invite), p_quote,
    p_ack, p_key), p_probe)
$$;
-- IA's status, its reason, and how many notifications of a type each member got.
create function pg_temp.st(p_types text[] default array[]::text[]) returns jsonb
language sql as $$
  select jsonb_build_object('s', r.status || coalesce('/' || r.closed_reason, ''),
    'drv', (select jsonb_agg(n.type order by n.type) from public.notifications as n
            where n.user_id = r.driver_id and n.type = any (p_types)),
    'pax', (select jsonb_agg(n.type order by n.type) from public.notifications as n
            where n.user_id = r.passenger_id and n.type = any (p_types)))
  from public.ride_requests as r where r.id = pg_temp.k('ia')
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Accept (03 §4.5): the passenger is the counterpart; the driver and anyone else get not_found, the invite unrevealed.
select is(pg_temp.out(pg_temp.accept('U-DRV', pg_temp.pq())), 'not_found', 'the inviting driver cannot accept its own invite');
select is(pg_temp.out(pg_temp.accept('U-INV', pg_temp.pq())), 'not_found', 'nor can another member');
select is(pg_temp.out(pg_temp.accept('U-PIN', pg_temp.pq(90, false, 'U-DRV'))), 'invalid_input',
  'the passenger''s quote must be its own: another asker''s quote is unknown');

-- The accept itself.
create temp table acc (v jsonb) on commit drop;
insert into acc select pg_temp.accept('U-PIN', pg_temp.pq(200), null, false, $q$select jsonb_build_object(
  'req', (select row(r.status, r.booking_id is not null, r.pickup_point = p.pin, r.pickup_label = p.pin_label,
      r.decided_at is not null)::text from public.ride_requests as r join public.passenger_requests as p
      on p.id = r.passenger_request_id where r.kind = 'invite' and r.trip_id = 'a2800000-0000-4000-8000-000000000001'
      and p.id = 'a3200000-0000-4000-8000-000000000002'),
  'booking', (select row(b.status, b.passenger_id = (select user_id from tests.personas where code = 'U-PIN'),
      b.pickup_label = p.pin_label, s.label = p.pin_label, s.point = p.pin, s.kind)::text
      from public.bookings as b join public.passenger_requests as p on p.id = 'a3200000-0000-4000-8000-000000000002'
      join public.trip_stops as s on s.booking_id = b.id where b.trip_id = 'a2800000-0000-4000-8000-000000000001'
      and b.passenger_id = p.passenger_id),
  'pin', (select row(p.status, p.matched_booking_id is not null)::text from public.passenger_requests as p
      where p.id = 'a3200000-0000-4000-8000-000000000002'),
  'trip', (select row(t.seats_booked, t.route_version)::text from public.trips as t
      where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'inbox', (select jsonb_agg(n.type order by n.type) from public.notifications as n
      where n.user_id = (select user_id from tests.personas where code = 'U-DRV') and n.type like 'invite.%'))$q$);
select is(acc.v #>> '{ok,outcome}', 'accepted', 'the passenger accepts: outcome accepted') from acc;
select is((select array_agg(x order by x) from acc, jsonb_object_keys(acc.v -> 'ok') as x),
  array['booking_id', 'outcome', 'price_locked_minor'], 'it returns the outcome, the booking and no price before X3');
select is(acc.v #>> '{probe,req}', '(accepted,t,t,t,t)',
  'IA is accepted with its booking, the pin''s point and the pin''s label, decided') from acc;
select is(acc.v #>> '{probe,booking}', '(confirmed,t,t,t,t,pickup)',
  'the booking is confirmed for U-PIN at the pin''s label; the new pickup stop is at the pin''s point') from acc;
select is(acc.v #>> '{probe,pin}', '(matched,t)', 'the pin is matched, with the booking (PR-2)') from acc;
select is(acc.v #>> '{probe,trip}', '(2,3)', 'T1: one more seat booked, the next route version') from acc;
select is(acc.v #>> '{probe,inbox}', '["invite.accepted"]', 'the driver is told invite.accepted') from acc;

-- A fresh quote that is not stale: a detour grown by 300 s is within invite.max_detour_growth_s; the promise already broken
-- when the driver invited needs no new ack from the passenger.
select is(pg_temp.out(pg_temp.accept('U-PIN', pg_temp.pq(90 + 300))), 'accepted',
  'a detour grown by exactly 300 s is not stale (DL-13)');
select is(pg_temp.out(pg_temp.accept('U-PIN', pg_temp.pq(90 + 301))), 'invite_stale',
  'a detour grown by 301 s makes the invite stale (DL-13)');
select is(pg_temp.accept('U-PIN', pg_temp.pq(90, true), null, false, 'select pg_temp.st(array[''invite.expired''])') #>> '{probe,s}',
  'expired/route_changed', 'a fresh quote that newly breaks the promise makes the invite stale: expired, route_changed');
select is(pg_temp.accept('U-PIN', pg_temp.pq(90, true), null, false, 'select pg_temp.st(array[''invite.expired''])') #>> '{probe,drv}',
  '["invite.expired"]', 'and the driver is told it expired');
select is(pg_temp.accept('U-PIN', pg_temp.pq(90, true)) #>> '{ok,outcome}', 'invite_stale', 'the outcome is invite_stale');

-- An invite sent on a quote that already broke the promise (the driver acknowledged) is not stale on a quote that does.
update public.ride_requests set breaks_promise = true where id = pg_temp.k('ia');
select is(pg_temp.out(pg_temp.accept('U-PIN', pg_temp.pq(90, true))), 'accepted',
  'a promise already broken and acknowledged by the driver needs no ack from the passenger');
update public.ride_requests set breaks_promise = false where id = pg_temp.k('ia');

-- The checks in accept's order.
select is(pg_temp.out(pg_temp.call('U-PIN', format('select public.accept_ride_request(%L, %L)', pg_temp.k('ia'),
  'a1500000-0000-4000-8000-0000000000ff'))), 'invalid_input', 'an unknown quote is quote_unknown');
update public.ride_requests set expires_at = now() - interval '1 minute' where id = pg_temp.k('ia');
select is(pg_temp.accept('U-PIN', pg_temp.pq(), null, false, 'select pg_temp.st(array[''invite.expired''])') #>> '{probe,s}',
  'expired/expiry', 'past its expiry: expired, committed');
select is(pg_temp.accept('U-PIN', pg_temp.pq()) #>> '{ok,outcome}', 'expired', 'and the outcome is expired');
select is(pg_temp.accept('U-PIN', pg_temp.pq(), null, false, 'select pg_temp.st(array[''invite.expired''])') #>> '{probe,drv}',
  '["invite.expired"]', 'the driver is told');
update public.ride_requests set expires_at = now() + interval '1 hour' where id = pg_temp.k('ia');

update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day' where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.accept('U-PIN', pg_temp.pq(), null, false, 'select pg_temp.st()') #>> '{probe,s}', 'cancelled/party_inactive',
  'the driver no longer active: cancelled, party_inactive');
select is(pg_temp.accept('U-PIN', pg_temp.pq()) #>> '{ok,outcome}', 'unavailable', 'and the outcome is unavailable');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-DRV');

insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'));
select is(pg_temp.out(pg_temp.accept('U-PIN', pg_temp.pq())), 'not_found', 'a block either way: not_found, nothing cancelled');
delete from public.blocks where blocker_id = pg_temp.uid('U-PIN');

update public.passenger_requests set status = 'cancelled' where id = pg_temp.k('r2');
select is(pg_temp.accept('U-PIN', pg_temp.pq(), null, false, 'select pg_temp.st()') #>> '{probe,s}', 'cancelled/pin_closed',
  'the pin no longer open: the invite is cancelled, pin_closed');
update public.passenger_requests set status = 'open' where id = pg_temp.k('r2');

savepoint s1;
update public.trips set seats_booked = seats_total where id = pg_temp.k('t1');
select is(pg_temp.out(pg_temp.accept('U-PIN', pg_temp.pq())), 'seat_unavailable', 'a full trip: seat_unavailable');
rollback to savepoint s1;
update public.trips set status = 'boarding' where id = pg_temp.k('t1');
select is(pg_temp.out(pg_temp.accept('U-PIN', pg_temp.pq())), 'invalid_state', 'a trip not scheduled: invalid_state');
rollback to savepoint s1;

-- Siblings and the pin: TC and TD are copies of T1 for U-BLK and U-INV (the same campus, direction and day). U-PIN's pending request on
-- TC is withdrawn, sibling_accepted; its other pending invite from the same pin, from TC's driver, is withdrawn,
-- pin_matched (PR-2); each driver is told in-app (request.auto_withdrawn). TC's driver is outside T1's.
do $d$
declare
  v_cols text := (select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position)
    from information_schema.columns as c where c.table_schema = 'public' and c.table_name = 'trips'
      and c.is_generated = 'NEVER' and c.column_name not in ('id', 'driver_id'));
  v_row record;
begin
  for v_row in select * from (values ('a2800000-0000-4000-8000-0000000000c1', 'U-BLK'),
    ('a2800000-0000-4000-8000-0000000000c2', 'U-INV')) as x (id, code)
  loop
    execute format('insert into public.trips (id, driver_id, %s) select %L, %L, %s from public.trips where id = %L',
      v_cols, v_row.id, (select user_id from tests.personas where code = v_row.code), v_cols,
      'a2800000-0000-4000-8000-000000000001');
  end loop;
end $d$;
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status,
  expires_at)
select 'a3100000-0000-4000-8000-0000000000a1', 'request', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'occurrence',
  'SRID=4326;POINT(35.5951 33.9235)', 'Jal el Dib', 'pending', now() + interval '1 hour'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000c1';
create temp table sib (v jsonb) on commit drop;
insert into sib select pg_temp.accept('U-PIN', pg_temp.pq(), null, false, $q$select jsonb_build_object(
  'req', (select r.status || '/' || coalesce(r.closed_reason, '') from public.ride_requests as r
          where r.id = 'a3100000-0000-4000-8000-0000000000a1'),
  'told', (select jsonb_agg(n.type) from public.notifications as n where n.type = 'request.auto_withdrawn'
          and n.user_id = (select user_id from tests.personas where code = 'U-BLK')))$q$);
select is(sib.v #>> '{probe,req}', 'withdrawn/sibling_accepted', 'U-PIN''s pending request on TC is withdrawn, sibling_accepted') from sib;
select is(sib.v #>> '{probe,told}', '["request.auto_withdrawn"]', 'and its driver is told in-app') from sib;
update public.ride_requests set status = 'withdrawn' where id = 'a3100000-0000-4000-8000-0000000000a1';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_label,
  status, expires_at)
select 'a3100000-0000-4000-8000-0000000000a2', 'invite', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'occurrence',
  pg_temp.k('r2'), 'Dbayeh', 'pending', now() + interval '1 hour'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000c1';
-- U-PIN's other pins: D1 on the next day and D2 from the campus the same day (a pin matches only its own direction and
-- day).
insert into public.passenger_requests (id, passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, expires_at)
select d.id, p.passenger_id, p.campus_id, d.direction::public.trip_direction, p.pin, p.pin_label, d.kind::public.time_kind,
  p.local_date + d.days, p.local_time, ((p.local_date + d.days) + p.local_time) at time zone 'Asia/Beirut', p.expires_at
from public.passenger_requests as p, (values ('a3200000-0000-4000-8000-0000000000d1'::uuid, 'to_campus', 'arrive_by', 1),
  ('a3200000-0000-4000-8000-0000000000d2'::uuid, 'from_campus', 'depart_at', 0)) as d (id, direction, kind, days)
where p.id = pg_temp.k('r2');
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_label,
  status, expires_at)
select 'a3100000-0000-4000-8000-0000000000a3', 'invite', t.id, pg_temp.uid('U-PIN'), t.driver_id, 'occurrence',
  'a3200000-0000-4000-8000-0000000000d1', 'Dbayeh', 'pending', now() + interval '1 hour'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000c2';
create temp table pm (v jsonb) on commit drop;
insert into pm select pg_temp.accept('U-PIN', pg_temp.pq(), null, false, $q$select jsonb_build_object(
  'a2', (select r.status || '/' || r.closed_reason from public.ride_requests as r
         where r.id = 'a3100000-0000-4000-8000-0000000000a2'),
  'a3', (select r.status || '/' || r.closed_reason from public.ride_requests as r
         where r.id = 'a3100000-0000-4000-8000-0000000000a3'),
  'told', (select jsonb_agg(n.dedupe_key) from public.notifications as n where n.type = 'request.auto_withdrawn'
           and n.user_id = (select user_id from tests.personas where code = 'U-BLK')
           and n.dedupe_key = 'request.auto_withdrawn:a3100000-0000-4000-8000-0000000000a2'),
  'pins', (select jsonb_object_agg(right(p.id::text, 2), p.status) from public.passenger_requests as p
           where p.passenger_id = (select user_id from tests.personas where code = 'U-PIN')))$q$);
select is(pm.v #>> '{probe,a2}', 'withdrawn/pin_matched', 'another pending invite from the same pin is withdrawn, pin_matched (PR-2)') from pm;
select is(pm.v #>> '{probe,a3}', 'withdrawn/sibling_accepted',
  'an invite from a pin of another day is a sibling of the day''s trip, not pin_matched') from pm;
select is(pm.v #>> '{probe,told}', '["request.auto_withdrawn:a3100000-0000-4000-8000-0000000000a2"]',
  'and its driver is told in-app, once') from pm;
select is(pm.v #>> '{probe,pins}', '{"02": "matched", "d1": "open", "d2": "open"}',
  'the pin of the need is matched; U-PIN''s pins for another day and for the other direction stay open') from pm;

-- The same effect when the driver accepts a request (PR-2 is inside accept_ride_request for both kinds): U-REQ holds an
-- open pin for T1's day and a pending invite from it on TC; U-DRV accepts RQ1 on Q1.
insert into public.passenger_requests (id, passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, expires_at)
select 'a3200000-0000-4000-8000-0000000000e1', pg_temp.uid('U-REQ'), p.campus_id, p.direction, p.pin, p.pin_label,
  p.time_kind, p.local_date, p.local_time, p.needed_at, p.expires_at
from public.passenger_requests as p where p.id = pg_temp.k('r2');
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_label,
  status, expires_at)
select 'a3100000-0000-4000-8000-0000000000a4', 'invite', t.id, pg_temp.uid('U-REQ'), t.driver_id, 'occurrence',
  'a3200000-0000-4000-8000-0000000000e1', 'Dbayeh', 'pending', now() + interval '1 hour'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000c1';
select is(pg_temp.call('U-DRV', $q$select public.accept_ride_request('a3100000-0000-4000-8000-000000000001',
    'a1500000-0000-4000-8000-000000000002')$q$, $q$select jsonb_build_object(
  'pin', (select p.status from public.passenger_requests as p where p.id = 'a3200000-0000-4000-8000-0000000000e1'),
  'inv', (select r.status || '/' || r.closed_reason from public.ride_requests as r
          where r.id = 'a3100000-0000-4000-8000-0000000000a4'))$q$) #>> '{probe}',
  '{"inv": "withdrawn/pin_matched", "pin": "matched"}', 'a driver accepting a request matches the passenger''s pin too (PR-2)');

-- The passenger already holds a seat for the need on TC: booking_conflict.
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s,
  window_start_at, window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot)
select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed', 'x', 0, t.departure_at, t.window_end_at, now(),
  t.edit_seq, 600, private.rules_snapshot() from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000c1';
select is(pg_temp.out(pg_temp.accept('U-PIN', pg_temp.pq())), 'booking_conflict',
  'a seat for the same need on another trip: booking_conflict');
delete from public.bookings where passenger_id = pg_temp.uid('U-PIN');

-- Idempotency (03 §1.4): the same key replays the stored answer, so one booking.
insert into k select 'pq1', pg_temp.pq();
select is(pg_temp.call('U-PIN', format($q$select jsonb_build_array(
    public.accept_ride_request(%L, %L, false, %L), public.accept_ride_request(%L, %L, false, %L))$q$,
  pg_temp.k('ia'), pg_temp.k('pq1'), 'a9000000-0000-4000-8000-000000000001',
  pg_temp.k('ia'), pg_temp.k('pq1'), 'a9000000-0000-4000-8000-000000000001'),
  $q$select (select count(*) from public.bookings where passenger_id = (select user_id from tests.personas
    where code = 'U-PIN'))::text::jsonb$q$) #>> '{probe}', '1', 'a replay with the same key books once');

select * from finish();
rollback;
