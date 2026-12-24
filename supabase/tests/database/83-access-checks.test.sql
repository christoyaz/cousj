-- Two access rules. (1) Design 02 DM-7 and §6.4.3 ("a driver never keeps a blocker's exact pickup"): once a seat is
-- no longer being driven to, a driver reads neither that pickup nor a route line through it. A running trip keeps
-- every live stop (08 §6.6: a block cancels "shared future bookings" only). (2) Design 06 R-11: a moderator does not
-- decide a contest that involves a staff member; an admin does. Fictitious people only.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(28);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona (aal2 for MOD and ADM by default), keeping its effects: its jsonb result, or
-- {state, message} when it raises.
create function pg_temp.run_as(p_code text, p_sql text, p_aal1 boolean default false) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, false, p_aal1);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  reset role; -- the session's own role again: it may switch triggers off for the arrangements
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- Arranges B1 (U-ACC's seat on T1) as BK-12 or BK-13 leave it: disputed, a disputed mark per role in p_marks, one open
-- dispute of p_subject, U-ACC unverified, the pickup code as asked. Written past the triggers.
create function pg_temp.arrange(p_subject text, p_before text, p_marks text[] default '{}', p_code boolean default false)
returns uuid
language plpgsql
as $$
declare
  v_dispute constant uuid := gen_random_uuid();
  v_mark bigint;
  v_role text;
begin
  set local session_replication_role = replica;
  delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
  delete from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000001';
  delete from public.reports;
  update public.bookings set status = 'disputed', status_before_dispute = p_before::public.booking_status,
    cancelled_at = null, completed_at = null,
    pickup_code_at = case when p_code then now() - interval '1 hour' end
  where id = 'a3300000-0000-4000-8000-000000000001';
  update public.profiles set verified_at = null where id = pg_temp.uid('U-ACC');
  foreach v_role in array p_marks loop
    insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until)
    values (case v_role when 'passenger' then pg_temp.uid('U-ACC') else pg_temp.uid('U-DRV') end, v_role::public.trip_role,
      'no_show', 'a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'disputed',
      now() + interval '1 day');
  end loop;
  select r.id into v_mark from public.reliability_events as r
  where r.booking_id = 'a3300000-0000-4000-8000-000000000001' order by r.id limit 1;
  insert into public.disputes (id, subject, trip_id, booking_id, reliability_event_id, opened_by, opened_role,
    against_user_id, reason_code, window_ends_at)
  values (v_dispute, p_subject::public.dispute_subject, 'a2800000-0000-4000-8000-000000000001',
    'a3300000-0000-4000-8000-000000000001', v_mark,
    case p_subject when 'passenger_no_show' then pg_temp.uid('U-ACC') when 'driver_no_show' then pg_temp.uid('U-DRV') end,
    case p_subject when 'passenger_no_show' then 'passenger' when 'driver_no_show' then 'driver' else 'system' end
      ::public.dispute_opener,
    case p_subject when 'passenger_no_show' then pg_temp.uid('U-DRV') when 'driver_no_show' then pg_temp.uid('U-ACC') end,
    case when p_subject in ('passenger_no_show', 'driver_no_show') then 'i_was_there' end, now() + interval '1 day');
  set local session_replication_role = origin;
  return v_dispute;
end;
$$;
-- The id of the mark of one role on B1.
create function pg_temp.mark(p_role text) returns bigint
language sql stable as $$
  select r.id from public.reliability_events as r
  where r.booking_id = 'a3300000-0000-4000-8000-000000000001' and r.role = p_role::public.trip_role
$$;
-- The marks argument for [role, decision, ...]: the booking's marks of those roles, each with its decision.
create function pg_temp.m(variadic p_pairs text[]) returns text
language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('event_id', pg_temp.mark(p_pairs[i]), 'decision', p_pairs[i + 1])), '[]')::text
  from generate_subscripts(p_pairs, 1) as i where i % 2 = 1
$$;
-- One call of admin_resolve_dispute as p_code; arguments as literals. p_marks is jsonb text.
create function pg_temp.resolve(p_code text, p_dispute uuid, p_decision text, p_status text, p_marks text default '[]',
  p_reason text default 'The driver''s own record shows the pickup.', p_message text default null,
  p_key text default 'c4200000-0000-4000-8000-0000000000e1', p_amount text default 'null', p_aal1 boolean default false)
returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format(
    'select public.admin_resolve_dispute(%L, %L, %L, %s, %L::jsonb, %L, %L, %L)', p_dispute, p_decision, p_status,
    p_amount, p_marks, p_reason, p_message, p_key), p_aal1)
$$;

-- What the driver reads of the passenger's pickup: rows in the table, stops in get_trip, and whether get_trip
-- gives the route line.
create function pg_temp.table_reads() returns int
language sql as $$
  select (pg_temp.run_as('U-DRV', 'select to_jsonb(count(*)) from public.trip_stops '
    || 'where trip_id = ''a2800000-0000-4000-8000-000000000001'' and label = ''Zouk Mosbeh roundabout'''))::text::int
$$;
create function pg_temp.trip() returns jsonb
language sql as $$ select pg_temp.run_as('U-DRV', 'select public.get_trip(''a2800000-0000-4000-8000-000000000001'')') $$;
create function pg_temp.trip_reads() returns int
language sql as $$
  select count(*)::int from jsonb_array_elements(pg_temp.trip() -> 'stops') as e
  where e ->> 'label' = 'Zouk Mosbeh roundabout'
$$;

-- Each case is arranged, read into psql variables and rolled back; the assertions follow (pgTAP's own rows would
-- roll back with the savepoint).

create function pg_temp.all_rows() returns int
language sql as $$
  select (pg_temp.run_as('U-DRV', 'select to_jsonb(count(*)) from public.trip_stops '
    || 'where trip_id = ''a2800000-0000-4000-8000-000000000001'''))::text::int
$$;
create function pg_temp.ends_read() returns int
language sql as $$
  select count(*)::int from jsonb_array_elements(pg_temp.trip() -> 'stops') as e
  where e ->> 'kind' in ('origin', 'destination')
$$;

-- A running trip: the passenger is aboard when a block appears.
savepoint s;
set local session_replication_role = replica;
update public.bookings set status = 'boarded', boarded_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
update public.trips set status = 'in_progress', started_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select pg_temp.table_reads() as run_table, pg_temp.trip_reads() as run_trip,
  (pg_temp.trip() ->> 'route' is not null) as run_route \gset
update public.trips set route_status = 'stale' where id = 'a2800000-0000-4000-8000-000000000001';
select (pg_temp.trip() ->> 'route' is not null) as run_stale_route \gset
rollback to savepoint s;

-- A boarding trip with the passenger aboard keeps the stop too.
set local session_replication_role = replica;
update public.bookings set status = 'boarded', boarded_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
update public.trips set status = 'boarding', boarding_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select pg_temp.table_reads() as boarding_table \gset
rollback to savepoint s;

-- A future seat, ended by the block itself.
select pg_temp.run_as('U-ACC', format('select public.block_user(%L)', pg_temp.uid('U-DRV'))) \g /dev/null
select pg_temp.table_reads() as fut_table, (pg_temp.trip() ->> 'route' is null) as fut_no_route,
  pg_temp.all_rows() as fut_rows, pg_temp.ends_read() as fut_ends \gset
-- Once the route is recomputed, the line and the other stops come back; the removed pickup does not.
set local session_replication_role = replica;
update public.trips set route_status = 'ready' where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select (pg_temp.trip() ->> 'route' is not null) as ready_route, pg_temp.table_reads() as ready_table,
  (pg_temp.all_rows() > 0) as ready_rows \gset
rollback to savepoint s;

-- A ride already taken, then the block.
set local session_replication_role = replica;
update public.bookings set status = 'completed', completed_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
update public.trip_stops set status = 'done' where booking_id = 'a3300000-0000-4000-8000-000000000001';
update public.trips set status = 'completed', completed_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select pg_temp.table_reads() as before_table \gset
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select pg_temp.table_reads() as past_table, pg_temp.trip_reads() as past_trip,
  (pg_temp.trip() ->> 'route' is null) as past_no_route, pg_temp.all_rows() as past_rows,
  pg_temp.ends_read() as past_ends \gset
rollback to savepoint s;
-- An arrived trip is past driving too.
set local session_replication_role = replica;
update public.bookings set status = 'completed', completed_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
update public.trips set status = 'arrived', arrived_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select pg_temp.table_reads() as arrived_table, pg_temp.all_rows() as arrived_rows,
  (pg_temp.trip() ->> 'route' is null) as arrived_no_route \gset
rollback to savepoint s;
-- The rider's account is gone after the ride: the stop loses its owner and the block row with it.
set local session_replication_role = replica;
update public.bookings set status = 'completed', completed_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
update public.trip_stops set status = 'done', owner_id = null where booking_id = 'a3300000-0000-4000-8000-000000000001';
update public.bookings set passenger_id = null where id = 'a3300000-0000-4000-8000-000000000001';
update public.trips set status = 'completed', completed_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select pg_temp.table_reads() as gone_table, pg_temp.trip_reads() as gone_trip,
  (pg_temp.trip() ->> 'route' is null) as gone_no_route \gset
rollback to savepoint s;

-- 06 R-11 on contests. MOD is no party in any case below.
insert into public.user_roles (user_id, role, reason) values (pg_temp.uid('U-ACC'), 'moderator', 'test');
select pg_temp.arrange('passenger_no_show', 'no_show', array['passenger']) as d \gset
select coalesce(pg_temp.resolve('MOD', :'d', 'void', 'completed', pg_temp.m('passenger', 'void')) ->> 'message', 'done')
  as staff_passenger \gset
select coalesce(pg_temp.resolve('ADM', :'d', 'void', 'completed', pg_temp.m('passenger', 'void'),
  p_key => 'c4200000-0000-4000-8000-0000000000e2') ->> 'status', 'refused') as by_admin \gset
rollback to savepoint s;
insert into public.user_roles (user_id, role, reason) values (pg_temp.uid('U-DRV'), 'moderator', 'test');
select pg_temp.arrange('passenger_no_show', 'no_show', array['passenger']) as d \gset
select coalesce(pg_temp.resolve('MOD', :'d', 'void', 'completed', pg_temp.m('passenger', 'void')) ->> 'message', 'done')
  as staff_driver \gset
select status::text as staff_driver_state from public.disputes where id = :'d' \gset
rollback to savepoint s;
-- Conflicting reports have no opener and no other side: the seat's passenger still counts.
insert into public.user_roles (user_id, role, reason) values (pg_temp.uid('U-ACC'), 'moderator', 'test');
select pg_temp.arrange('conflicting_no_show', 'no_show', array['passenger']) as d \gset
select coalesce(pg_temp.resolve('MOD', :'d', 'void', 'completed', pg_temp.m('passenger', 'void')) ->> 'message', 'done')
  as conflicting \gset
rollback to savepoint s;
insert into public.user_roles (user_id, role, reason) values (pg_temp.uid('U-DRV'), 'moderator', 'test');
select pg_temp.arrange('conflicting_no_show', 'no_show', array['passenger']) as d \gset
select coalesce(pg_temp.resolve('MOD', :'d', 'void', 'completed', pg_temp.m('passenger', 'void')) ->> 'message', 'done')
  as conflicting_driver \gset
rollback to savepoint s;
-- The trip-level late-arrival contest, where the staff member is the driver.
insert into public.user_roles (user_id, role, reason) values (pg_temp.uid('U-DRV'), 'moderator', 'test');
set local session_replication_role = replica;
delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
insert into public.disputes (id, subject, trip_id, opened_by, opened_role, reason_code, window_ends_at)
values ('a3800000-0000-4000-8000-0000000000e9', 'late_arrival', 'a2800000-0000-4000-8000-000000000001',
  pg_temp.uid('U-DRV'), 'driver', 'road_closure', now() + interval '1 day');
set local session_replication_role = origin;
select coalesce(pg_temp.resolve('MOD', 'a3800000-0000-4000-8000-0000000000e9', 'void', null) ->> 'message', 'done')
  as late_driver \gset
rollback to savepoint s;

select is(:'run_table'::int, 1, 'running trip: the driver keeps the stop of a passenger who still holds a seat');
select is(:'run_trip'::int, 1, 'running trip: get_trip keeps that stop too');
select ok(:'run_route'::boolean, 'running trip: the driver keeps the route');
select is(:'fut_table'::int, 0, 'after the block the driver does not read the removed pickup');
select ok(:'fut_no_route'::boolean, 'nor a route line that still runs through it (route stale)');
select is(:'before_table'::int, 1, 'control: without a block the driver reads the past pickup');
select is(:'past_table'::int, 0, 'past ride: the driver does not read the blocker''s pickup from the table');
select is(:'past_trip'::int, 0, 'past ride: nor through get_trip');
select ok(:'past_no_route'::boolean, 'past ride: nor as a route line through it');
select is(:'staff_passenger'::text, 'forbidden', 'a moderator does not decide a staff passenger''s contest');
select is(:'by_admin'::text, 'decided', 'an admin does');
select is(:'staff_driver'::text, 'forbidden', 'nor one whose other side is a staff driver');
select is(:'staff_driver_state'::text, 'open', 'which stays open');
select is(:'late_driver'::text, 'forbidden', 'nor a late-arrival contest of a staff driver');

select ok(:'run_stale_route'::boolean, 'running trip: a stale route is still given');
select is(:'boarding_table'::int, 1, 'boarding trip: a live stop stays');
select is(:'fut_rows'::int, 0, 'no stop row, so no leg measured from the removed pickup, while the route is stale');
select is(:'fut_ends'::int, 2, 'get_trip still lists both ends');
select ok(:'ready_route'::boolean and :'ready_rows'::boolean and :'ready_table'::int = 0,
  'recomputed: the line and the other stops come back, the removed pickup does not');
select is(:'past_rows'::int, 0, 'past ride: no leg measured from the blocker''s pickup');
select is(:'past_ends'::int, 2, 'past ride: get_trip still lists both ends');
select is(:'arrived_table'::int, 0, 'arrived trip: hidden too');
select is(:'conflicting'::text, 'forbidden', 'a conflicting report of a staff passenger is an admin''s');
select is(:'arrived_rows'::int, 0, 'arrived trip: no stop row');
select ok(:'arrived_no_route'::boolean, 'arrived trip: no route');
select is(:'gone_table'::int + :'gone_trip'::int, 0, 'a deleted rider''s pickup does not come back');
select ok(:'gone_no_route'::boolean, 'nor a line through it');
select is(:'conflicting_driver'::text, 'forbidden', 'a conflicting report of a staff driver''s trip is an admin''s');
select * from finish();
rollback;
