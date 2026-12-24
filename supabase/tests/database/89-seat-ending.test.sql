-- B37 part 4a (design 03 §3.6 SB-4, §4.6; 05 M34): ending a standing weekly seat and reading it. The seat is SB1 (U-ACC on
-- the series S1 of U-DRV, Monday); B1 is U-ACC's seat on T1, linked to it here. Who may call each RPC is the generated
-- matrix; this file proves the rules. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(47);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.sb() returns uuid language sql immutable as $$ select 'a3700000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.b1() returns uuid language sql immutable as $$ select 'a3300000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.t1() returns uuid language sql immutable as $$ select 'a2800000-0000-4000-8000-000000000001'::uuid $$;

-- Runs p_sql as a persona, then (as the owner) the probe, whose jsonb is returned with the result: {"ok": …, "probe": …}
-- or {state, message, detail}. Always rolled back.
create function pg_temp.call(p_code text, p_sql text, p_probe text default 'select null::jsonb') returns jsonb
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
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v, 'probe', v_probe)::text;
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
create function pg_temp.msg(p_r jsonb) returns text language sql immutable as $$ select p_r ->> 'message' $$;

-- B1 renewed from SB1 on T1, an occurrence of S1.
update public.trips set series_id = 'a2900000-0000-4000-8000-000000000001' where id = pg_temp.t1();
update public.bookings set series_booking_id = pg_temp.sb() where id = pg_temp.b1();

create function pg_temp.seat() returns text language sql volatile as $$
  select concat_ws(',', sb.status, coalesce(sb.ended_reason, ''), (sb.ended_at is not null)::text)
  from public.series_bookings as sb where sb.id = pg_temp.sb()
$$;
create function pg_temp.told() returns jsonb language sql volatile as $$
  select coalesce(jsonb_agg(n.user_id order by n.user_id), '[]') from public.notifications as n
  where n.type = 'series_booking.ended' and n.ctx ->> 'series_booking_id' = pg_temp.sb()::text
$$;
create function pg_temp.probe() returns text language sql immutable as $$
  select $q$ select jsonb_build_object('seat', pg_temp.seat(), 'told', pg_temp.told(),
    'booking', (select b.status from public.bookings as b where b.id = pg_temp.b1())) $q$
$$;

-- A copy of a row with every timestamptz column but created_at and updated_at moved n weeks, and the given overrides.
create function pg_temp.clone(p_table regclass, p_id uuid, p_over jsonb, p_weeks integer) returns void
language plpgsql as $$
declare
  v_cols text;
  v_shift jsonb;
begin
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols
  from pg_catalog.pg_attribute as a
  where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped and a.attgenerated = '';
  execute format($f$select coalesce(jsonb_object_agg(k.key, to_jsonb((k.value #>> '{}')::timestamptz + %s * interval '7 days')), '{}')
    from %s as t, jsonb_each(to_jsonb(t)) as k
    where t.id = %L and k.key in (select a.attname from pg_catalog.pg_attribute as a
      where a.attrelid = %L::regclass and a.atttypid = 'timestamptz'::regtype and a.attname not in ('created_at', 'updated_at'))
      and k.value <> 'null'::jsonb$f$, p_weeks, p_table, p_id, p_table) into v_shift;
  execute format($f$insert into %s (%s) select %s from (select (jsonb_populate_record(null::%s, to_jsonb(t) || %L::jsonb || %L::jsonb)).*
    from %s as t where t.id = %L) as r$f$, p_table, v_cols, v_cols, p_table, v_shift, p_over, p_table, p_id);
end;
$$;

-- 1. end_series_booking
select is(pg_temp.seat(), 'active,,false', 'set-up: SB1 is live');
create temp table e1 as select pg_temp.call('U-ACC', format('select public.end_series_booking(%L)', pg_temp.sb()), pg_temp.probe()) as r;
select is((select (r #> '{ok}') - 'ended_at' from e1),
  jsonb_build_object('series_booking_id', pg_temp.sb(), 'status', 'ended', 'ended_reason', 'ended_by_passenger'),
  'the passenger ends it: the answer names the seat, ended, and who');
select is((select r #>> '{probe,seat}' from e1), 'ended,ended_by_passenger,true', 'the seat is ended with its reason and time');
select is((select r #> '{probe,told}' from e1), jsonb_build_array(pg_temp.uid('U-DRV')), 'the driver is told, the passenger is not');
select is((select r #>> '{probe,booking}' from e1), 'confirmed', 'the booked week stays');
create temp table e2 as select pg_temp.call('U-DRV', format('select public.end_series_booking(%L)', pg_temp.sb()), pg_temp.probe()) as r;
select is((select r #>> '{ok,ended_reason}' from e2), 'ended_by_driver', 'the driver ends it: reason by the driver');
select is((select r #> '{probe,told}' from e2), jsonb_build_array(pg_temp.uid('U-ACC')), 'the passenger is told');
select is(pg_temp.msg(pg_temp.call('U-UNR', format('select public.end_series_booking(%L)', pg_temp.sb()))), 'not_found',
  'a stranger gets not_found');
select is(pg_temp.msg(pg_temp.call('U-ACC', format('select public.end_series_booking(%L)', gen_random_uuid()))), 'not_found',
  'an unknown seat is not_found');
select is(pg_temp.msg(pg_temp.call('U-ACC', 'select public.end_series_booking(null)')), 'not_found', 'a null id is not_found');
savepoint again;
update public.series_bookings set status = 'ended', ended_at = now() - interval '1 hour', ended_reason = 'series_ended'
where id = pg_temp.sb();
create temp table e3 as select pg_temp.call('U-ACC', format('select public.end_series_booking(%L)', pg_temp.sb()), pg_temp.probe()) as r;
select is((select r #>> '{ok,ended_reason}' from e3), 'series_ended', 'a seat already ended answers with its first reason');
select is((select r #>> '{probe,seat}' from e3), 'ended,series_ended,true', 'and is not written again');
select is((select r #> '{probe,told}' from e3), '[]'::jsonb, 'nobody is told twice');
rollback to savepoint again;
savepoint paused;
update public.series_bookings set status = 'paused' where id = pg_temp.sb();
select is(pg_temp.call('U-ACC', format('select public.end_series_booking(%L)', pg_temp.sb())) #>> '{ok,status}', 'ended',
  'a paused seat can be ended');
rollback to savepoint paused;
savepoint blocked;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(pg_temp.msg(pg_temp.call('U-ACC', format('select public.end_series_booking(%L)', pg_temp.sb()))), 'not_found',
  'a block between the two hides the seat from the passenger');
select is(pg_temp.msg(pg_temp.call('U-DRV', format('select public.end_series_booking(%L)', pg_temp.sb()))), 'not_found',
  'and from the driver');
rollback to savepoint blocked;

-- 2. get_series_booking
create temp table g1 as select pg_temp.call('U-ACC', format('select public.get_series_booking(%L)', pg_temp.sb())) as r;
select is((select r #>> '{ok,as}' from g1), 'passenger', 'the passenger reads their seat');
select is((select array_agg(k order by k) from jsonb_object_keys((select r #> '{ok}' from g1)) as k),
  array['as', 'ended_at', 'ended_reason', 'id', 'member', 'pickup_label', 'pickup_offset_s', 'series', 'status', 'upcoming',
    'weekday'], 'with exactly these keys');
select is((select (r #> '{ok}') - 'upcoming' - 'series' - 'member' from g1),
  jsonb_build_object('id', pg_temp.sb(), 'status', 'active', 'weekday', 1, 'as', 'passenger', 'pickup_label', 'Zouk Mosbeh',
    'pickup_offset_s', 300, 'ended_at', null, 'ended_reason', null), 'the seat''s own fields');
select is((select r #>> '{ok,member,user_id}' from g1), pg_temp.uid('U-DRV')::text, 'the other side is the driver');
select is((select array_agg(k order by k) from jsonb_object_keys((select r #> '{ok,member}' from g1)) as k),
  array['first_name', 'last_name', 'user_id', 'verified'], 'with a name and the Verified flag only');
select is((select jsonb_typeof(r #> '{ok,member,verified}') from g1), 'boolean', 'verified is a boolean');
select is((select r #>> '{ok,series,campus,code}' from g1), 'CST', 'the series'' campus');
select is((select r #>> '{ok,series,local_departure_time}' from g1), '07:30', 'its departure time of day');
select is((select array_agg(k order by k) from jsonb_object_keys((select r #> '{ok,series}' from g1)) as k),
  array['campus', 'direction', 'ends_on', 'id', 'local_departure_time', 'paused_until', 'status', 'tz'], 'and these keys');
select is((select r #> '{ok,upcoming}' from g1),
  jsonb_build_array(jsonb_build_object('trip_id', pg_temp.t1(), 'booking_id', pg_temp.b1(),
    'departure_at', (select to_jsonb(t.departure_at) from public.trips as t where t.id = pg_temp.t1()),
    'booking_status', 'confirmed')), 'the booked week is listed');
create temp table g2 as select pg_temp.call('U-DRV', format('select public.get_series_booking(%L)', pg_temp.sb())) as r;
select is((select r #>> '{ok,as}' from g2), 'driver', 'the driver reads it too');
select is((select r #>> '{ok,member,user_id}' from g2), pg_temp.uid('U-ACC')::text, 'and the other side is the passenger');
select is(pg_temp.msg(pg_temp.call('U-UNR', format('select public.get_series_booking(%L)', pg_temp.sb()))), 'not_found',
  'a stranger gets not_found');
savepoint gblocked;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select is(pg_temp.msg(pg_temp.call('U-DRV', format('select public.get_series_booking(%L)', pg_temp.sb()))), 'not_found',
  'a block either way hides the seat');
rollback to savepoint gblocked;
savepoint gended;
update public.series_bookings set status = 'ended', ended_at = now(), ended_reason = 'ended_by_driver' where id = pg_temp.sb();
select is(pg_temp.call('U-ACC', format('select public.get_series_booking(%L)', pg_temp.sb())) #>> '{ok,ended_reason}',
  'ended_by_driver', 'an ended seat still reads, with its reason');
select is(jsonb_array_length(pg_temp.call('U-ACC', format('select public.get_series_booking(%L)', pg_temp.sb())) #> '{ok,upcoming}'),
  1, 'and its booked weeks, which stay');
savepoint gcancelled;
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = pg_temp.b1();
select is(jsonb_array_length(pg_temp.call('U-ACC', format('select public.get_series_booking(%L)', pg_temp.sb())) #> '{ok,upcoming}'),
  0, 'a cancelled week is not listed');
rollback to savepoint gcancelled;
rollback to savepoint gended;
savepoint gcap;
-- nine more booked weeks (copies of T1 and B1, a week apart): only the next eight, soonest first
create temp table copies as
select g.n, gen_random_uuid() as trip_id, gen_random_uuid() as booking_id from generate_series(1, 9) as g (n);
select pg_temp.clone('public.trips', pg_temp.t1(), jsonb_build_object('id', c.trip_id,
  'occurrence_date', (select t.occurrence_date + c.n * 7 from public.trips as t where t.id = pg_temp.t1())), c.n) from copies as c;
select pg_temp.clone('public.bookings', pg_temp.b1(), jsonb_build_object('id', c.booking_id, 'trip_id', c.trip_id, 'pickup_stop_id', null), c.n)
from copies as c;
create temp table g3 as select pg_temp.call('U-ACC', format('select public.get_series_booking(%L)', pg_temp.sb())) as r;
select is(jsonb_array_length((select r #> '{ok,upcoming}' from g3)), 8, 'ten booked weeks: the next eight are listed');
select is((select r #>> '{ok,upcoming,0,trip_id}' from g3), pg_temp.t1()::text, 'soonest first');
rollback to savepoint gcap;

-- 3. the locks: ending a seat holds its series FOR NO KEY UPDATE before the seat is written (§1.8 level 1).
create extension if not exists pgrowlocks with schema extensions;
create temp table series_modes (series_id uuid not null, modes text[] not null);
grant all on series_modes to public;
-- A series of its own for the lock probe, that nothing in this file has touched (pgrowlocks shows the members of a multixact
-- whether or not they were rolled back, so a series used twice would show the first call's lock): S7, with a seat (SB7 ...),
-- a trip (T7 ...) and a booking (B7 ...) some weeks on.
create function pg_temp.id(p_prefix text, p_n integer) returns uuid
language sql immutable as $$ select (p_prefix || '-0000-4000-8000-00000000000' || p_n)::uuid $$;
create function pg_temp.mk(p_n integer) returns void
language plpgsql as $$
begin
  insert into public.trip_series select (jsonb_populate_record(null::public.trip_series,
    to_jsonb(s) || jsonb_build_object('id', pg_temp.id('a2900000', p_n)))).* from public.trip_series as s
    where s.id = 'a2900000-0000-4000-8000-000000000001';
  insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
  values (pg_temp.id('a3700000', p_n), pg_temp.id('a2900000', p_n), pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'), 1, 'Nine', 60);
  perform pg_temp.clone('public.trips', pg_temp.t1(), jsonb_build_object('id', pg_temp.id('a2800000', p_n),
    'series_id', pg_temp.id('a2900000', p_n),
    'occurrence_date', (select t.occurrence_date + (21 - p_n) * 7 from public.trips as t where t.id = pg_temp.t1())), 21 - p_n);
  perform pg_temp.clone('public.bookings', pg_temp.b1(), jsonb_build_object('id', pg_temp.id('a3300000', p_n),
    'trip_id', pg_temp.id('a2800000', p_n), 'pickup_stop_id', null, 'series_booking_id', pg_temp.id('a3700000', p_n)), 21 - p_n);
end;
$$;
select pg_temp.mk(7);

savepoint lk3;
create or replace function private.tell_seat_ended(p_seat uuid, p_to uuid) returns void
language plpgsql volatile set search_path = ''
as $f$
begin
  delete from pg_temp.series_modes;
  insert into pg_temp.series_modes
    select s.id, r.modes from extensions.pgrowlocks('public.trip_series') as r join public.trip_series as s on s.ctid = r.locked_row;
end;
$f$;
select tests.authenticate_as('U-ACC');
select public.end_series_booking('a3700000-0000-4000-8000-000000000007');
select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
select (exists (select 1 from series_modes as m where m.series_id = 'a2900000-0000-4000-8000-000000000007'
    and m.modes && array['For No Key Update', 'No Key Update']) and not exists (select 1 from series_modes as m where m.modes && array['For Update'])) as ok_series3 \gset
rollback to savepoint lk3;
select ok(:'ok_series3'::boolean, 'ending a seat holds its series FOR NO KEY UPDATE, never FOR UPDATE, before the seat is written');

-- 4. a member's deletion ends their standing seats (03 §3.18, SB-4): the passenger's own, and those on a deleted driver's series
savepoint delp;
select private.deletion_effects(pg_temp.uid('U-ACC'), now());
select is(pg_temp.seat(), 'ended,ended_by_passenger,true', 'a deleted passenger''s seat ends, under a reason that says nothing about the account');
select is(pg_temp.told(), jsonb_build_array(pg_temp.uid('U-DRV')), 'and the driver is told');
rollback to savepoint delp;
savepoint deld;
select private.deletion_effects(pg_temp.uid('U-DRV'), now());
select is(pg_temp.seat(), 'ended,series_ended,true', 'a deleted driver''s series ends its seats');
select is(pg_temp.told(), jsonb_build_array(pg_temp.uid('U-ACC')), 'and the passenger is told');
rollback to savepoint deld;
select is(pg_temp.seat(), 'active,,false', 'set-up: nothing of the two calls stayed');

-- 5. the whole deletion: a passenger who blocked the driver is deleted, and the driver reads nothing of their seat
create function pg_temp.reads(p_code text) returns bigint language plpgsql as $$
declare
  v bigint;
begin
  perform tests.authenticate_as(p_code);
  select count(*) into v from public.series_bookings as sb where sb.id = 'a3700000-0000-4000-8000-000000000001';
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.flip(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
update public.series_bookings set pickup_point = 'POINT(35.6 33.95)'::extensions.geography where id = pg_temp.sb();
select is(pg_temp.reads('U-DRV'), 1::bigint, 'before any block the driver reads the seat');
select pg_temp.uid('U-DRV') as drv \gset
select tests.authenticate_as('U-ACC');
select public.block_user(:'drv'::uuid, gen_random_uuid());
select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
select is(pg_temp.reads('U-DRV'), 0::bigint, 'the block hides it from the driver');
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '5 days'
  where user_id = (select user_id from tests.personas where code = 'U-ACC') $q$);
select is(svc.delete_account(pg_temp.uid('U-ACC'), now() + interval '11 days') ->> 'user_id', pg_temp.uid('U-ACC')::text,
  'the passenger is deleted, though they held a live seat');
select is((select count(*) from public.series_bookings where id = pg_temp.sb()), 0::bigint,
  'the seat went with them, so the driver they blocked reads no pickup place after the block row is gone');
select is(pg_temp.reads('U-DRV'), 0::bigint, 'and the driver reads nothing of it');

-- 6. a member scheduled for deletion starts no standing seat (private.refuse_scheduled_deletion)
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '1 day'
  where user_id = (select user_id from tests.personas where code = 'U-CXL') $q$);
select throws_ok(format($q$ insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
  values ('a2900000-0000-4000-8000-000000000001', %L, %L, 2, 'Late', 0) $q$, pg_temp.uid('U-CXL'), pg_temp.uid('U-DRV')),
  'PT403', 'account_inactive', 'a member scheduled for deletion starts no standing seat');

select * from finish();
rollback;
