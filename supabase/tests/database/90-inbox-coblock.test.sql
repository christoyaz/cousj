-- B36 (03 §1.7 rule 3, DL-3, §3.7 step 2, RQ-4): private.emit mutes a notice when its recipient blocked the actor, but
-- a block between two PASSENGERS (or two drivers) must not hide news about the recipient's own trip:
-- trip.route_changed (their pickup moved, with a free cancel) and request.auto_withdrawn (their request closed).
-- Neither notice may name or point to the blocked member. U-ACC, seated on T1, blocks U-PIN (another passenger),
-- who accepts the driver's invite; U-INV, driver of another trip, blocks the accepting driver U-DRV.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(11);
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


insert into public.push_tokens (user_id, token, platform, app_version)
select pg_temp.uid(c), 'ExponentPushToken[zzz' || replace(c, '-', '') || ']', 'android', '1.0.0' from unnest(array['U-ACC']) as c;

create function pg_temp.moved() returns uuid language plpgsql as $$
declare v private.route_quotes; begin
  select * into v from private.route_quotes as q where q.id = 'a1500000-0000-4000-8000-000000000003';
  v.id := gen_random_uuid(); v.requested_by := pg_temp.uid('U-PIN');
  -- every stop after the origin moves 10 minutes later
  v.stops := (select jsonb_agg(case when o = 1 then x else
      jsonb_set(x, '{eta_at}', to_jsonb(((x->>'eta_at')::timestamptz + interval '10 minutes'))) end order by o)
    from jsonb_array_elements(v.stops) with ordinality e(x,o));
  v.shifts := (select jsonb_agg(jsonb_build_object('stop_id', x->>'stop_id', 'shift_s', 600))
    from jsonb_array_elements(v.stops) e(x) where x->>'kind' = 'pickup' and x->>'stop_id' is not null);
  insert into private.route_quotes select v.*;
  return v.id; end $$;
create temp table q as select pg_temp.moved() as id;
create temp table p (t text); insert into p values ($q$select jsonb_build_object(
  'free', (select b.free_cancel_until is not null from public.bookings b where b.trip_id = 'a2800000-0000-4000-8000-000000000001' and b.passenger_id = pg_temp.uid('U-ACC') and b.status = 'confirmed'),
  'told', (select count(*) from public.notifications n where n.user_id = pg_temp.uid('U-ACC') and n.type = 'trip.route_changed'),
  'keys', (select jsonb_agg(k order by k) from public.notifications n, jsonb_object_keys(n.ctx) as k
    where n.user_id = pg_temp.uid('U-ACC') and n.type = 'trip.route_changed'),
  'leak', (select bool_or(n.ctx::text ilike any (array['%' || pg_temp.uid('U-PIN')::text || '%',
      '%' || p.first_name || '%', '%' || p.last_name || '%']))
    from public.notifications n, public.profiles p
    where n.user_id = pg_temp.uid('U-ACC') and p.id = pg_temp.uid('U-PIN')),
  'push', (select jsonb_agg(o.generic_key) from private.notification_outbox o
    where o.recipient_id = pg_temp.uid('U-ACC') and o.event_type = 'trip.route_changed'))$q$);
create temp table c as select pg_temp.call('U-PIN', format('select public.accept_ride_request(%L, %L)', pg_temp.k('ia'), q.id), p.t) as v from q, p;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-PIN'));
create temp table d as select pg_temp.call('U-PIN', format('select public.accept_ride_request(%L, %L)', pg_temp.k('ia'), q.id), p.t) as v from q, p;
select is(v #>> '{probe,told}', '1', 'control, no block: U-ACC is told that the pickup moved') from c;
select is(v #>> '{ok,outcome}', 'accepted', 'with the block the invite is still accepted') from d;
select is(v #>> '{probe,free}', 'true', 'and U-ACC''s pickup moved over the threshold') from d;
select is(v #>> '{probe,told}', '1', 'U-ACC is told that their own pickup moved') from d;
select is(v #> '{probe,keys}', '["booking_id", "campus_id", "departure_at", "direction", "driver_name", "trip_id"]'::jsonb,
  'the row names their own booking and trip and its driver') from d;
select is(v #>> '{probe,leak}', 'false', 'and nothing of the passenger they blocked') from d;
select is(v #> '{probe,push}', '["push.trip_update"]'::jsonb, 'with the generic push, which names nobody') from d;

-- The same rule loses request.auto_withdrawn: U-INV (driver of a second trip that day) blocked U-DRV, not the requester.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_distance_m, route_duration_s, route_version, status)
select 'a3900000-0000-4000-8000-0000000000f1', t.occurrence_date, pg_temp.uid('U-INV'), t.campus_id, t.direction, t.home_pin, t.home_label,
  t.departure_at, t.latest_arrival_at, t.planned_arrival_at, t.window_end_at, 3, 20300, 1320, 1, 'scheduled'
from public.trips t where t.id = 'a2800000-0000-4000-8000-000000000001';
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status, expires_at)
select 'a3900000-0000-4000-8000-0000000000f2', 'request', t.id, pg_temp.uid('U-REQ'), t.driver_id, 'occurrence',
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'pending', t.departure_at - interval '15 minutes'
from public.trips t where t.id = 'a3900000-0000-4000-8000-0000000000f1';
create function pg_temp.sib() returns int language plpgsql as $$ declare n text; begin
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('U-DRV'))::text, true);
    perform private.withdraw_siblings((select r.id from public.ride_requests r where r.passenger_id = pg_temp.uid('U-REQ')
      and r.trip_id = 'a2800000-0000-4000-8000-000000000001' and r.status = 'pending'), now());
    raise exception using errcode='P0099', detail = (select count(*) from public.notifications x
      where x.user_id = pg_temp.uid('U-INV') and x.type = 'request.auto_withdrawn')::text;
  exception when sqlstate 'P0099' then get stacked diagnostics n = pg_exception_detail; end;
  perform set_config('request.jwt.claims','',true); return n::int; end $$;
select is(pg_temp.sib(), 1, 'control, no block: the other driver is told U-REQ''s request closed');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-INV'), pg_temp.uid('U-DRV'));
select is(pg_temp.sib(), 1, 'a driver who blocked the ACCEPTING driver is still told their own requester left');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('U-DRV'))::text, true);
select private.emit('request.created', pg_temp.uid('U-INV'), '{}', 'coblock:muted-actor');
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from public.notifications where dedupe_key = 'coblock:muted-actor'), 0,
  'every other notice about an act of a blocked member stays muted');
select * from finish();
rollback;
