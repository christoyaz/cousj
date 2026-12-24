-- B37 part 1 (design 02 §4, §5.3, §6.4.4, §6.4.5, §9; 03 §3.6 SB-1 to SB-4): the standing weekly booking's table, its
-- enum, its status edges, its policy, the series link for standing passengers (private.rls_series_member) and the
-- bookings' link to it. Who reads which row is also the generated matrix (supabase/tests/rls/public.series_bookings.test.sql).
-- No RPC yet: the rows are made by the fixtures. Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(50);
set local search_path = "$user", public, extensions;

-- name type [not null] [default …], in column order (09-member-places' helper).
create function pg_temp.columns_of(p_table regclass) returns text[]
language sql stable as $$
  select array_agg(
    a.attname || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod)
      || case when a.attnotnull then ' not null' else '' end
      || coalesce(' default ' || pg_catalog.pg_get_expr(d.adbin, d.adrelid), '')
    order by a.attnum)
  from pg_catalog.pg_attribute as a
  left join pg_catalog.pg_attrdef as d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped
$$;
create function pg_temp.fk_of(p_table regclass, p_column text) returns text
language sql stable as $$
  select c.confrelid::regclass::text || ' ' || c.confdeltype::text
  from pg_catalog.pg_constraint as c
  join pg_catalog.pg_attribute as a on a.attrelid = c.conrelid and a.attname = p_column
  where c.conrelid = p_table and c.contype = 'f' and c.conkey = array[a.attnum]
$$;
-- The SQLSTATE of a statement, or 'ok'; it always rolls back.
create function pg_temp.state_of(p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
begin
  begin
    execute p_sql;
    raise exception using errcode = 'P0099', message = 'rollback';
  exception
    when sqlstate 'P0099' then return 'ok';
    when others then get stacked diagnostics v_state = returned_sqlstate; return v_state;
  end;
end;
$$;
-- Runs a query as a persona: {"ok": result} or {state, message}. The call is rolled back.
create function pg_temp.call(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
      v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  return v;
end;
$$;

-- 1. The table as 02 §6.4.4 names it, and its enum (02 §4).
select is(pg_temp.columns_of('public.series_bookings'), array[
  'id uuid not null default gen_random_uuid()', 'series_id uuid not null', 'passenger_id uuid', 'driver_id uuid',
  'weekday smallint not null', 'pickup_point geography(Point,4326)', 'pickup_label text not null',
  'pickup_offset_s integer not null', 'status series_booking_status not null default ''active''::series_booking_status',
  'ended_reason text', 'consecutive_unfunded smallint not null default 0', 'created_from_request_id uuid',
  'created_at timestamp with time zone not null default now()', 'updated_at timestamp with time zone not null default now()',
  'ended_at timestamp with time zone'], 'series_bookings has the columns of 02 §6.4.4');
select is(enum_range(null::public.series_booking_status)::text[], array['active', 'paused', 'ended'],
  'series_booking_status is active, paused, ended (02 §4)');
select is(pg_temp.fk_of('public.series_bookings', 'series_id'), 'trip_series c', 'series_bookings.series_id → trip_series, cascade');
select is(pg_temp.fk_of('public.series_bookings', 'passenger_id'), 'profiles n', 'series_bookings.passenger_id → profiles, set null (the profile''s delete trigger removes the seats first: 89-seat-ending)');
select is(pg_temp.fk_of('public.series_bookings', 'driver_id'), 'profiles n', 'series_bookings.driver_id → profiles, set null');
select is(pg_temp.fk_of('public.series_bookings', 'created_from_request_id'), 'ride_requests n',
  'series_bookings.created_from_request_id → ride_requests, set null');
select ok((select c.relrowsecurity from pg_catalog.pg_class as c where c.oid = 'public.series_bookings'::regclass),
  'RLS is enabled on series_bookings');
select is((select array_agg(p.privilege_type::text order by p.privilege_type::text) from information_schema.role_table_grants as p
  where p.table_schema = 'public' and p.table_name = 'series_bookings' and p.grantee = 'authenticated'), array['SELECT'],
  'authenticated may only select (no client write, 02 DM-1)');
select is((select count(*) from information_schema.role_table_grants as p
  where p.table_schema = 'public' and p.table_name = 'series_bookings' and p.grantee in ('anon', 'service_role')), 0::bigint,
  'anon and service_role hold nothing on it');

-- 2. The keys and checks (02 §6.4.4): SB1 is U-ACC's Monday on S1.
select is((select count(*) from public.series_bookings), 1::bigint, 'the fixtures hold one standing booking, SB1');
select is(pg_temp.state_of($$insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
  select s.series_id, s.passenger_id, s.driver_id, 1, 'Other', 60 from public.series_bookings as s$$), '23505',
  'one live standing seat per passenger, series and weekday');
select is(pg_temp.state_of($$insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s, status, ended_at)
  select s.series_id, s.passenger_id, s.driver_id, 1, 'Other', 60, 'ended', now() from public.series_bookings as s$$), 'ok',
  'an ended one does not hold the weekday');
select is(pg_temp.state_of($$insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
  select s.series_id, s.passenger_id, s.driver_id, 8, 'Other', 60 from public.series_bookings as s$$), '23514', 'the weekday is 1 to 7');
select is(pg_temp.state_of($$insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
  select s.series_id, null, s.driver_id, 2, 'Other', 60 from public.series_bookings as s$$), '23514',
  'a live one has a passenger');
select is(pg_temp.state_of($$insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s, status)
  select s.series_id, s.passenger_id, s.driver_id, 3, 'Other', 60, 'ended' from public.series_bookings as s$$), '23514',
  'an ended one has its ended_at');
select is(pg_temp.state_of($$insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s, ended_at)
  select s.series_id, s.passenger_id, s.driver_id, 3, 'Other', 60, now() from public.series_bookings as s$$), '23514',
  'and a live one has none');
select is(pg_temp.state_of($$insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s, consecutive_unfunded)
  select s.series_id, s.passenger_id, s.driver_id, 3, 'Other', 60, -1 from public.series_bookings as s$$), '23514',
  'unfunded renewals count from zero');
select is((select s.consecutive_unfunded from public.series_bookings as s), 0::smallint, 'SB1 has no unfunded renewals');

-- 3. The status edges (02 §9, 03 §3.6): active ⇄ paused, either → ended, nothing leaves ended.
select is(pg_temp.state_of($$update public.series_bookings set status = 'paused'$$), 'ok', 'active → paused');
select is(pg_temp.state_of($$update public.series_bookings set status = 'ended', ended_at = now(), ended_reason = 'x'$$), 'ok',
  'active → ended');
select is(pg_temp.state_of($q$do $x$ begin
  update public.series_bookings set status = 'paused';
  update public.series_bookings set status = 'active'; end $x$$q$), 'ok', 'paused → active');
select is(pg_temp.state_of($q$do $x$ begin
  update public.series_bookings set status = 'ended', ended_at = now();
  update public.series_bookings set status = 'active', ended_at = null; end $x$$q$), 'PT409', 'ended → active is refused');
select is(pg_temp.state_of($q$do $x$ begin
  update public.series_bookings set status = 'ended', ended_at = now();
  update public.series_bookings set status = 'paused', ended_at = null; end $x$$q$), 'PT409', 'ended → paused is refused');

-- 4. The series link for standing passengers (02 §5.3): a live standing passenger reads the series and its exceptions.
select is(pg_temp.call('U-ACC', $$select count(*) from public.trip_series$$), '{"ok": 1}'::jsonb, 'U-ACC reads S1 (standing passenger)');
select is(pg_temp.call('U-ACC', $$select count(*) from public.trip_series_exceptions$$), '{"ok": 1}'::jsonb,
  'and its exceptions');
select is(pg_temp.call('U-CXL', $$select count(*) from public.trip_series$$), '{"ok": 0}'::jsonb, 'U-CXL, not standing, reads nothing');
select is(pg_temp.call('U-DRV', $$select count(*) from public.series_bookings$$), '{"ok": 1}'::jsonb, 'the driver reads SB1');
select is(pg_temp.call('U-ACC', $$select count(*) from public.series_bookings$$), '{"ok": 1}'::jsonb, 'the passenger reads SB1');
select is(pg_temp.call('U-CXL', $$select count(*) from public.series_bookings$$), '{"ok": 0}'::jsonb, 'nobody else reads it');

-- 4b. Who counts (review round 1): a paused standing seat still reads, an ended one does not, only its own series,
-- and neither a block (either way) nor a suspension keeps the series readable (DM-7, DM-8).
savepoint paused_seat;
update public.series_bookings set status = 'paused';
select is(pg_temp.call('U-ACC', $$select count(*) from public.trip_series$$), '{"ok": 1}'::jsonb, 'a paused standing seat still reads S1');
select is(pg_temp.state_of($$insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
  select s.series_id, s.passenger_id, s.driver_id, 1, 'Other', 60 from public.series_bookings as s$$), '23505',
  'and it holds its weekday: a second live one is refused');
rollback to savepoint paused_seat;
savepoint ended_seat;
update public.series_bookings set status = 'ended', ended_at = now();
select is(pg_temp.call('U-ACC', $$select count(*) from public.trip_series$$), '{"ok": 0}'::jsonb, 'an ended one reads nothing');
rollback to savepoint ended_seat;
savepoint other_series;
insert into public.trip_series (driver_id, campus_id, direction, home_pin, home_label, weekdays, local_departure_time,
  local_latest_arrival_time, seats_total, starts_on)
select driver_id, campus_id, direction, home_pin, 'Other', '{2}', '08:00', '08:30', 3, starts_on
from public.trip_series where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.call('U-ACC', $$select count(*) from public.trip_series$$), '{"ok": 1}'::jsonb,
  'a standing passenger reads their own series only, not another of the same driver');
rollback to savepoint other_series;
savepoint driver_blocks;
insert into public.blocks (blocker_id, blocked_id) select d.user_id, a.user_id
  from tests.personas as d, tests.personas as a where d.code = 'U-DRV' and a.code = 'U-ACC';
select is(pg_temp.call('U-ACC', $$select count(*) from public.trip_series$$), '{"ok": 0}'::jsonb, 'a block by the driver closes the series');
select is(pg_temp.call('U-ACC', $$select count(*) from public.trip_series_exceptions$$), '{"ok": 0}'::jsonb, 'and its skipped dates');
rollback to savepoint driver_blocks;
savepoint passenger_blocks;
insert into public.blocks (blocker_id, blocked_id) select a.user_id, d.user_id
  from tests.personas as d, tests.personas as a where d.code = 'U-DRV' and a.code = 'U-ACC';
select is(pg_temp.call('U-ACC', $$select count(*) from public.trip_series$$), '{"ok": 0}'::jsonb, 'so does a block by the passenger');
rollback to savepoint passenger_blocks;
savepoint passenger_suspended;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
  where user_id = (select user_id from tests.personas where code = 'U-ACC');
select is(pg_temp.call('U-ACC', $$select count(*) from public.trip_series$$), '{"ok": 0}'::jsonb, 'a suspended member reads nothing');
rollback to savepoint passenger_suspended;

-- 4d. Round 2: the table's own policy keeps DM-7 (a block hides the standing seat both ways), a co-passenger reads
-- only their own row, the touch trigger and the last edge.
savepoint sb_blocks;
insert into public.blocks (blocker_id, blocked_id) select d.user_id, a.user_id
  from tests.personas as d, tests.personas as a where d.code = 'U-DRV' and a.code = 'U-ACC';
select is(pg_temp.call('U-ACC', $$select count(*) from public.series_bookings$$), '{"ok": 0}'::jsonb, 'a block by the driver hides SB1 from its passenger');
select is(pg_temp.call('U-DRV', $$select count(*) from public.series_bookings$$), '{"ok": 0}'::jsonb, 'and from the driver who blocked');
rollback to savepoint sb_blocks;
savepoint sb_blocks_back;
insert into public.blocks (blocker_id, blocked_id) select a.user_id, d.user_id
  from tests.personas as d, tests.personas as a where d.code = 'U-DRV' and a.code = 'U-ACC';
select is(pg_temp.call('U-DRV', $$select count(*) from public.series_bookings$$), '{"ok": 0}'::jsonb, 'a block by the passenger hides it from the driver too');
rollback to savepoint sb_blocks_back;
savepoint co_passenger;
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
select s.series_id, c.user_id, s.driver_id, 2, 'Other', 60
from public.series_bookings as s, tests.personas as c where c.code = 'U-CXL';
select is(pg_temp.call('U-ACC', $$select count(*) from public.series_bookings$$), '{"ok": 1}'::jsonb, 'a co-passenger''s standing seat is not read by U-ACC');
select is(pg_temp.call('U-CXL', $$select count(*) from public.series_bookings$$), '{"ok": 1}'::jsonb, 'nor theirs by the other');
select is(pg_temp.call('U-DRV', $$select count(*) from public.series_bookings$$), '{"ok": 2}'::jsonb, 'the driver reads both');
rollback to savepoint co_passenger;
savepoint sb_touch;
update public.series_bookings set updated_at = now() - interval '1 day';
update public.series_bookings set pickup_label = 'Elsewhere';
select ok((select updated_at > now() - interval '1 hour' from public.series_bookings), 'a change touches updated_at');
rollback to savepoint sb_touch;
select is(pg_temp.state_of($q$do $x$ begin
  update public.series_bookings set status = 'paused';
  update public.series_bookings set status = 'ended', ended_at = now(); end $x$$q$), 'ok', 'paused → ended');

-- 4c. The rest of 02 §6.4.4: the checks and the three plain indexes.
select is(pg_temp.state_of($$insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
  select s.series_id, s.passenger_id, s.driver_id, 0, 'Other', 60 from public.series_bookings as s$$), '23514', 'weekday 0 is refused');
select is(pg_temp.state_of($$insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
  select s.series_id, s.passenger_id, s.driver_id, 4, E'bad\x01', 60 from public.series_bookings as s$$), '23514',
  'a label has no control character');
select is(pg_temp.state_of($$insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s, ended_reason)
  select s.series_id, s.passenger_id, s.driver_id, 4, 'Other', 60, '' from public.series_bookings as s$$), '23514',
  'an ended reason is clean text or null');
select is((select array_agg(i.indexname::text order by i.indexname::text) from pg_catalog.pg_indexes as i
  where i.schemaname = 'public' and i.indexname in ('series_bookings_renewal_idx', 'series_bookings_passenger_idx', 'bookings_series_booking_idx')),
  array['bookings_series_booking_idx', 'series_bookings_passenger_idx', 'series_bookings_renewal_idx'], 'the three plain indexes exist');

-- 5. The bookings' link (02 §6.4.5).
select is(pg_temp.fk_of('public.bookings', 'series_booking_id'), 'series_bookings n', 'bookings.series_booking_id → series_bookings, set null');

select * from finish();
rollback;
