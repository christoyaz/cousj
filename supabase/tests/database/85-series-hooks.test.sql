-- B37 part 3a (design 03 §3.6 SB-2, SB-3, SB-4, §4.9, §1.8): the standing weekly seats follow their series and their pair.
-- A series paused pauses its standing seats; resumed, the seats of members who are still active and not blocked come back
-- (a suspended passenger's stays paused); ended, they end (reason series_ended, the passenger told). A block between the
-- passenger and the driver ends the standing seats between them, silently (a notice would show the block). Every path that
-- changes a series' status is covered, because the hook is a trigger on trip_series. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(27);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs accept_ride_request as a persona, then (as the owner) the probe query, whose single jsonb value is returned
-- with the result: {"ok": result, "probe": …} or {state, message, detail}. Always rolled back unless p_keep.
create function pg_temp.accept(p_code text, p_request uuid, p_quote uuid, p_ack boolean default false,
  p_key uuid default null, p_probe text default 'select null::jsonb', p_keep boolean default false) returns jsonb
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
    v := public.accept_ride_request(p_request, p_quote, p_ack, p_key);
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

-- Runs a statement as a persona: {"ok": result} or {state, message, detail}; rolled back.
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
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.callk(p_code text, p_sql text) returns void
language plpgsql as $$
begin
  perform tests.authenticate_as(p_code);
  execute p_sql;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
end;
$$;
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then coalesce(p #>> '{ok,outcome}', 'ok') else concat_ws(' ', p ->> 'message', p #>> '{detail,rule}') end
$$;


create function pg_temp.sb(p_id text default 'a3700000-0000-4000-8000-000000000001') returns text
language sql as $$
  select sb.status::text || ':' || coalesce(sb.ended_reason, '-') || ':' || (sb.ended_at is not null)::text
  from public.series_bookings as sb where sb.id = p_id::uuid
$$;

-- SB1 is U-ACC's standing Monday seat on S1 (driver U-DRV); S1 starts active.
select is(pg_temp.sb(), 'active:-:false', 'set-up: the standing seat is active');

-- A second series of the same driver, with another passenger's standing seat: nothing below may touch it.
insert into public.trip_series select (jsonb_populate_record(null::public.trip_series,
  to_jsonb(s) || '{"id": "a2900000-0000-4000-8000-0000000000f1"}'::jsonb)).* from public.trip_series as s
  where s.id = 'a2900000-0000-4000-8000-000000000001';
insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
values ('a3700000-0000-4000-8000-0000000000f1', 'a2900000-0000-4000-8000-0000000000f1', pg_temp.uid('U-CXL'),
  pg_temp.uid('U-DRV'), 3, 'Other series', 60);

-- SB-2, SB-3: pause and resume of the series.
savepoint pause_resume;
update public.trip_series set status = 'paused' where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.sb(), 'paused:-:false', 'a paused series pauses its standing seat');
select is(pg_temp.sb('a3700000-0000-4000-8000-0000000000f1'), 'active:-:false', 'and only its own: another series'' seat stays active');
update public.trip_series set status = 'active' where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.sb(), 'active:-:false', 'and a resumed series brings it back');
select is(pg_temp.sb('a3700000-0000-4000-8000-0000000000f1'), 'active:-:false', 'without touching another series'' seat');
rollback to savepoint pause_resume;

savepoint resume_suspended;
update public.trip_series set status = 'paused' where id = 'a2900000-0000-4000-8000-000000000001';
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '3 days'
  where user_id = pg_temp.uid('U-ACC');
update public.trip_series set status = 'active' where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.sb(), 'paused:-:false', 'a suspended passenger''s seat stays paused when the series resumes');
rollback to savepoint resume_suspended;

savepoint resume_blocked;
update public.trip_series set status = 'paused' where id = 'a2900000-0000-4000-8000-000000000001';
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
update public.trip_series set status = 'active' where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.sb(), 'paused:-:false', 'a block between the two keeps it paused too');
rollback to savepoint resume_blocked;
savepoint resume_blocked_by_passenger;
update public.trip_series set status = 'paused' where id = 'a2900000-0000-4000-8000-000000000001';
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
update public.trip_series set status = 'active' where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.sb(), 'paused:-:false', 'a block by the passenger keeps it paused as well');
rollback to savepoint resume_blocked_by_passenger;

savepoint resume_driver_suspended;
update public.trip_series set status = 'paused' where id = 'a2900000-0000-4000-8000-000000000001';
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '3 days'
  where user_id = pg_temp.uid('U-DRV');
update public.trip_series set status = 'active' where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.sb(), 'paused:-:false', 'a suspended driver''s series resumes without its standing seats');
rollback to savepoint resume_driver_suspended;

savepoint pause_leaves_ended;
update public.series_bookings set status = 'ended', ended_at = now() - interval '1 day', ended_reason = 'passenger_ended'
  where id = 'a3700000-0000-4000-8000-000000000001';
update public.trip_series set status = 'paused' where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.sb(), 'ended:passenger_ended:true', 'an ended seat stays ended when the series pauses');
rollback to savepoint pause_leaves_ended;

-- SB-4: the series ends.
savepoint series_end;
update public.trip_series set status = 'ended', ended_at = now() where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.sb(), 'ended:series_ended:true', 'an ended series ends its standing seat');
select is((select count(*) from public.notifications as n where n.user_id = pg_temp.uid('U-ACC') and n.type = 'series_booking.ended'),
  1::bigint, 'and tells the passenger');
select is(pg_temp.sb('a3700000-0000-4000-8000-0000000000f1'), 'active:-:false', 'and only that series'' seats end');
rollback to savepoint series_end;
savepoint series_end_paused;
update public.trip_series set status = 'paused' where id = 'a2900000-0000-4000-8000-000000000001';
update public.trip_series set status = 'ended', ended_at = now() where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.sb(), 'ended:series_ended:true', 'a paused seat ends with the series too');
rollback to savepoint series_end_paused;
savepoint already_ended;
update public.series_bookings set status = 'ended', ended_at = now() - interval '1 day', ended_reason = 'passenger_ended'
  where id = 'a3700000-0000-4000-8000-000000000001';
update public.trip_series set status = 'ended', ended_at = now() where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.sb(), 'ended:passenger_ended:true', 'an ended seat keeps its own reason when the series ends');
select is((select count(*) from public.notifications as n where n.user_id = pg_temp.uid('U-ACC') and n.type = 'series_booking.ended'),
  0::bigint, 'and nobody is told again');
rollback to savepoint already_ended;

-- The driver's own RPCs (PR 734) move the status, so the trigger covers them.
savepoint rpc_pause;
select pg_temp.callk('U-DRV', format($f$select public.pause_trip_series(%L, null, false, null, null, false, null)$f$, 'a2900000-0000-4000-8000-000000000001'::uuid));
select is(pg_temp.sb(), 'paused:-:false', 'pause_trip_series pauses the standing seat');
rollback to savepoint rpc_pause;
savepoint rpc_resume;
select pg_temp.callk('U-DRV', format($f$select public.pause_trip_series(%L, null, false, null, null, false, null)$f$, 'a2900000-0000-4000-8000-000000000001'::uuid));
select pg_temp.callk('U-DRV', format($f$select public.resume_trip_series(%L, null)$f$, 'a2900000-0000-4000-8000-000000000001'::uuid));
select is(pg_temp.sb(), 'active:-:false', 'resume_trip_series brings it back');
rollback to savepoint rpc_resume;
savepoint rpc_end;
select pg_temp.callk('U-DRV', format($f$select public.end_trip_series(%L, false, null, null, false, null)$f$, 'a2900000-0000-4000-8000-000000000001'::uuid));
select is(pg_temp.sb(), 'ended:series_ended:true', 'end_trip_series ends it');
select is((select count(*) from public.notifications as n where n.user_id = pg_temp.uid('U-ACC') and n.type = 'series_booking.ended'),
  1::bigint, 'and tells the passenger');
rollback to savepoint rpc_end;

-- A block between the pair (block_user, either side).
savepoint block_by_passenger;
select pg_temp.callk('U-ACC', format($f$select public.block_user(%L)$f$, pg_temp.uid('U-DRV')));
select is(pg_temp.sb(), 'ended:party_inactive:true', 'a block by the passenger ends the standing seat');
select is((select count(*) from public.notifications as n where n.type = 'series_booking.ended'), 0::bigint,
  'with no notice (it would show the block)');
rollback to savepoint block_by_passenger;
-- The reason stays neutral: after an unblock the passenger's policy shows the row again, and it must not say "blocked".
savepoint block_then_unblock;
select pg_temp.callk('U-DRV', format($f$select public.block_user(%L)$f$, pg_temp.uid('U-ACC')));
select pg_temp.callk('U-DRV', format($f$select public.unblock_user(%L)$f$, pg_temp.uid('U-ACC')));
select is(pg_temp.call('U-ACC', $$select to_jsonb((select sb.ended_reason from public.series_bookings as sb
    where sb.id = 'a3700000-0000-4000-8000-000000000001'))$$) #>> '{ok}', 'party_inactive',
  'after an unblock the passenger reads a neutral reason, not "blocked"');
rollback to savepoint block_then_unblock;
savepoint block_by_driver;
select pg_temp.callk('U-DRV', format($f$select public.block_user(%L)$f$, pg_temp.uid('U-ACC')));
select is(pg_temp.sb(), 'ended:party_inactive:true', 'a block by the driver ends it too');
select is((select count(*) from public.notifications as n where n.type = 'series_booking.ended'), 0::bigint,
  'and the blocked passenger is not told (that would show the block)');
rollback to savepoint block_by_driver;
savepoint block_paused;
update public.series_bookings set status = 'paused' where id = 'a3700000-0000-4000-8000-000000000001';
select pg_temp.callk('U-ACC', format($f$select public.block_user(%L)$f$, pg_temp.uid('U-DRV')));
select is(pg_temp.sb(), 'ended:party_inactive:true', 'a paused one ends too');
rollback to savepoint block_paused;
savepoint block_other;
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
values ('a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-CXL'), pg_temp.uid('U-DRV'), 2, 'Other', 60);
select pg_temp.callk('U-ACC', format($f$select public.block_user(%L)$f$, pg_temp.uid('U-DRV')));
select is((select sb.status::text from public.series_bookings as sb where sb.passenger_id = pg_temp.uid('U-CXL') and sb.weekday = 2), 'active',
  'a block ends only the standing seats of that pair');
rollback to savepoint block_other;

select * from finish();
rollback;
