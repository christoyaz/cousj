-- B37 part 3a (design 03 §3.6 SB-2, SB-3, SB-4, §4.9, §1.8): the standing weekly seats follow their series and their pair.
-- A series paused pauses its standing seats; resumed, the seats of members who are still active and not blocked come back
-- (a suspended passenger's too, B37 part 8h: it is never paused by the suspension, so a pause and resume must not leave it paused;
-- one whose member is not active and not suspended stays paused); ended, they end (reason series_ended, the passenger told). A block between the
-- passenger and the driver leaves them as they are (block_user is not touched; the policy hides them, and the renewal leaves them).
-- Every path that changes a series' status is covered, because the hook is a trigger on trip_series. The hourly job's end-date
-- step and a member's deletion lock their series in one ascending pass (§1.8 level 2). Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(33);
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
select is(pg_temp.sb(), 'active:-:false', 'a suspended passenger''s seat comes back when the series resumes (B37 part 8h: the suspension never paused it)');
rollback to savepoint resume_suspended;

savepoint resume_not_active;
update public.trip_series set status = 'paused' where id = 'a2900000-0000-4000-8000-000000000001';
update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid('U-ACC');
update public.trip_series set status = 'active' where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.sb(), 'paused:-:false', 'a seat of a member who is neither active nor suspended stays paused when the series resumes');
rollback to savepoint resume_not_active;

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

-- A block between the pair: block_user does not touch the standing seat (it needs no seat lock beside its user locks, which
-- deadlocked with the materialiser); the policy hides the seat from both while the block stands, and the renewal leaves it.
savepoint block_leaves_seat;
select pg_temp.callk('U-ACC', format($f$select public.block_user(%L)$f$, pg_temp.uid('U-DRV')));
select is(pg_temp.sb(), 'active:-:false', 'a block leaves the standing seat as it is');
select is((select count(*) from public.notifications as n where n.type = 'series_booking.ended'), 0::bigint, 'with no notice');
select is(pg_temp.call('U-ACC', $$select to_jsonb((select count(*) from public.series_bookings))$$) #>> '{ok}', '0',
  'and the blocker no longer reads it');
select is(pg_temp.call('U-DRV', $$select to_jsonb((select count(*) from public.series_bookings where passenger_id is not null))$$) #>> '{ok}', '1',
  'while the driver still reads the other passenger''s seat on the series (only that pair is hidden)');
rollback to savepoint block_leaves_seat;


-- The hourly job: SE-4 ends the due series one by one, ascending, and the standing seats follow.
savepoint job_end;
update public.trip_series set ends_on = (now() at time zone tz)::date - 1 where id in
  ('a2900000-0000-4000-8000-000000000001', 'a2900000-0000-4000-8000-0000000000f1');
select private.job_materialise_series(now());
select is(pg_temp.sb(), 'ended:series_ended:true', 'the hourly job''s end-date step ends the standing seat with its series');
select is(pg_temp.sb('a3700000-0000-4000-8000-0000000000f1'), 'ended:series_ended:true', 'for each due series');
select is((select count(*) from public.notifications as n where n.type = 'series_booking.ended'), 2::bigint, 'and tells each passenger');
rollback to savepoint job_end;
savepoint job_end_one;
update public.trip_series set ends_on = (now() at time zone tz)::date - 1 where id = 'a2900000-0000-4000-8000-000000000001';
select private.job_materialise_series(now());
select is(pg_temp.sb('a3700000-0000-4000-8000-0000000000f1'), 'active:-:false', 'a series not yet due keeps its seat');
rollback to savepoint job_end_one;

-- §1.8 level 2: a member's deletion holds the series where the member has a live standing seat, FOR NO KEY UPDATE, before its first
-- user lock (a resume or an end of that series takes its seats and then its driver's user lock, so the other order deadlocks).
-- U-CXL's seat is on a copy of the series made here (F3), so that no earlier statement of this file (the job's end step and its
-- savepoint rollbacks touched F1) has left a lock mode on its row: only the deletion itself can put one there.
savepoint deletion_locks_series;
create extension pgrowlocks with schema extensions;
create temp table series_modes (series_id uuid not null, modes text[] not null);
grant all on series_modes to public;
insert into public.trip_series select (jsonb_populate_record(null::public.trip_series,
  to_jsonb(s) || '{"id": "a2900000-0000-4000-8000-0000000000f3"}'::jsonb)).* from public.trip_series as s
  where s.id = 'a2900000-0000-4000-8000-000000000001';
insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
values ('a3700000-0000-4000-8000-0000000000f3', 'a2900000-0000-4000-8000-0000000000f3', pg_temp.uid('U-CXL'),
  pg_temp.uid('U-DRV'), 4, 'Fourth series', 60);
create temp table lock_log (seq bigserial primary key, id uuid not null);
grant all on lock_log to public;
grant usage on sequence lock_log_seq_seq to public;
create or replace function private.lock_key(p_kind text, p_id uuid) returns bigint
language plpgsql volatile set search_path = ''
as $f$
begin
  if p_kind is null or p_id is null then
    raise exception using errcode = 'XX000', message = 'lock_key_null';
  end if;
  if p_kind = 'user' then
    if not exists (select 1 from pg_temp.lock_log) then
      insert into pg_temp.series_modes
        select s.id, r.modes from extensions.pgrowlocks('public.trip_series') as r join public.trip_series as s on s.ctid = r.locked_row;
    end if;
    insert into pg_temp.lock_log (id) values (p_id);
  end if;
  return ('x' || left(md5(p_kind || ':' || p_id::text), 16))::bit(64)::bigint;
end;
$f$;
select private.deletion_effects(pg_temp.uid('U-CXL'), now());
select ok(exists (select 1 from series_modes as m where m.series_id = 'a2900000-0000-4000-8000-0000000000f3'
    and m.modes && array['For No Key Update', 'No Key Update']),
  'a deletion holds the series of the member''s standing seat FOR NO KEY UPDATE when its first user lock starts');
select is(pg_temp.sb('a3700000-0000-4000-8000-0000000000f3'), 'ended:ended_by_passenger:true', 'and ends that seat as the member is deleted');
rollback to savepoint deletion_locks_series;

-- The same for svc.delete_account, which takes the locks itself (series, then trips) before it calls the effects. The effects lock the
-- right series again, so the probe is taken where the effects start: a wrapper reads the series' lock modes first. A copy of
-- svc.delete_account that locks only the member's own series lets the trips come first and fails here.
savepoint account_locks_series;
create extension pgrowlocks with schema extensions;
create temp table series_modes (series_id uuid not null, modes text[] not null);
grant all on series_modes to public;
-- A third copy of the series, made here, so that no earlier statement of this file has left a lock on its row.
insert into public.trip_series select (jsonb_populate_record(null::public.trip_series,
  to_jsonb(s) || '{"id": "a2900000-0000-4000-8000-0000000000f2"}'::jsonb)).* from public.trip_series as s
  where s.id = 'a2900000-0000-4000-8000-000000000001';
insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
values ('a3700000-0000-4000-8000-0000000000f2', 'a2900000-0000-4000-8000-0000000000f2', pg_temp.uid('U-CXL'),
  pg_temp.uid('U-DRV'), 4, 'Third series', 60);
alter function private.deletion_effects(uuid, timestamptz) rename to deletion_effects_real;
create function private.deletion_effects(p_uid uuid, p_now timestamptz) returns jsonb
language plpgsql volatile set search_path = ''
as $f$
begin
  insert into pg_temp.series_modes
    select s.id, r.modes from extensions.pgrowlocks('public.trip_series') as r join public.trip_series as s on s.ctid = r.locked_row;
  return private.deletion_effects_real(p_uid, p_now);
end;
$f$;
-- Requested 10 days ago: past the seventh-day floor (20261224100000) and the tenth-day due date.
update public.profile_private set deletion_requested_at = now() - interval '10 days' where user_id = pg_temp.uid('U-CXL');
select svc.delete_account(pg_temp.uid('U-CXL'), now());
select ok(exists (select 1 from series_modes as m where m.series_id = 'a2900000-0000-4000-8000-0000000000f2'
    and m.modes && array['For No Key Update', 'No Key Update']),
  'svc.delete_account holds the series of the member''s standing seat FOR NO KEY UPDATE before the effects start');
select is((select count(*)::int from public.series_bookings as sb where sb.passenger_id = pg_temp.uid('U-CXL')), 0,
  'and the deleted member''s seat row is gone');
rollback to savepoint account_locks_series;

select * from finish();
rollback;
