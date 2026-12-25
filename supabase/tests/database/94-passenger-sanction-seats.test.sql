-- B37 part 8h (design 03 §3.6 SB-2, SB-4, §3.17, §1.8): a member's own standing weekly seats follow the member's sanction. A ban
-- ends them (SB-4), a suspension changes none (a paused seat on an active series would show the driver the suspension; the
-- renewal, part 8e, makes nothing for a passenger who is not active); a driver's pause and resume brings a suspended passenger's
-- seat back (the series trigger); a seat already ended is left as it is, another passenger's seat on the same series is not
-- touched, and a driver's ban still ends the seats of their series. The driver's notice survives a driver who blocked the
-- moderator (sent through the sanction notice path). The
-- seat's reason is the neutral ended_by_passenger (the driver reads it, and it must not say why). The series of the member's live
-- seats are locked FOR NO KEY UPDATE before the trips (03 §1.8 level 2). Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(18);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;
-- The seats of S1 by weekday: status and, for an ended one, its reason.
create function pg_temp.seats() returns text
language sql stable as $$
  select string_agg(sb.status::text || coalesce(':' || sb.ended_reason, ''), ',' order by sb.weekday)
  from public.series_bookings as sb where sb.series_id = 'a2900000-0000-4000-8000-000000000001'
$$;

-- Runs one statement as a persona (aal2 for staff), keeping its effects: its jsonb result, or {state, message} when it raises.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, false);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- SB1 is U-ACC's Monday on S1 (the fixtures); U-REQ takes Tuesday on the same series.
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
values ('a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'), 2, 'Dbayeh', 120);
select is(pg_temp.seats(), 'active,active', 'set-up: two live standing seats on S1');

savepoint ban;
select private.suspend_effects(pg_temp.uid('U-ACC'), 'infinity', now());
select is(pg_temp.seats(), 'ended:ended_by_passenger,active',
  'a ban ends the passenger''s own seat with the neutral reason, and not another passenger''s');
select ok((select sb.ended_at is not null from public.series_bookings as sb where sb.id = 'a3700000-0000-4000-8000-000000000001'),
  'and stamps its end');
select is((select jsonb_build_object('driver', count(*) filter (where n.user_id = pg_temp.uid('U-DRV')),
    'passenger', count(*) filter (where n.user_id = pg_temp.uid('U-ACC')))
  from public.notifications as n where n.type = 'series_booking.ended'
    and n.ctx ->> 'series_booking_id' = 'a3700000-0000-4000-8000-000000000001'),
  '{"driver": 1, "passenger": 0}'::jsonb, 'the driver is told once, as for any ended seat, and the banned passenger is not told here');
rollback to savepoint ban;

savepoint suspension;
select private.suspend_effects(pg_temp.uid('U-ACC'), now() + interval '3 days', now());
select is(pg_temp.seats(), 'active,active', 'a suspension changes no seat of the passenger (a paused seat would show the driver why)');
select private.suspend_effects(pg_temp.uid('U-ACC'), 'infinity', now());
select is(pg_temp.seats(), 'ended:ended_by_passenger,active', 'a ban after the suspension ends the seat');
rollback to savepoint suspension;

savepoint ended_already;
select private.end_standing_seat('a3700000-0000-4000-8000-000000000001', 'ended_by_driver', now() - interval '1 day', false);
select private.suspend_effects(pg_temp.uid('U-ACC'), 'infinity', now());
select is(pg_temp.seats(), 'ended:ended_by_driver,active', 'a seat that already ended keeps its first ending');
rollback to savepoint ended_already;

savepoint driver_ban;
select private.suspend_effects(pg_temp.uid('U-DRV'), 'infinity', now());
select is(pg_temp.seats(), 'ended:series_ended,ended:series_ended', 'a driver''s ban still ends the seats of their series');
rollback to savepoint driver_ban;

-- The notice reaches the driver through the real RPC, even when the driver has blocked the moderator who bans (the notice path
-- clears the caller's claims; private.emit alone drops it for a blocked caller).
savepoint blocked_moderator;
select vault.create_secret('fictitious-test-key-b37-8h', 'ban_hash_key', 'pgTAP only; rolled back');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('ADM'));
select is(pg_temp.run_as('ADM', format('select public.admin_apply_sanction(%L::uuid, ''ban'', ''Repeated rude messages.'', null, ''{}''::uuid[], null, ''other'')',
    pg_temp.uid('U-ACC'))) ->> 'status', 'banned', 'a ban through the RPC, with the driver having blocked the moderator');
select is((select count(*) from public.notifications as n where n.user_id = pg_temp.uid('U-DRV') and n.type = 'series_booking.ended'
    and n.ctx ->> 'series_booking_id' = 'a3700000-0000-4000-8000-000000000001'), 1::bigint,
  'the driver still gets the one notice of the ended seat');
rollback to savepoint blocked_moderator;

-- The series trigger: a driver's pause and resume brings a suspended passenger's seat back, so the seat never shows the suspension.
savepoint pause_resume;
-- A real suspension, through the RPC (it sets the profile and runs the effects).
select is(pg_temp.run_as('MOD', format('select public.admin_apply_sanction(%L::uuid, ''suspend_7d'', ''Repeated rude messages.'', null, ''{}''::uuid[], null, ''other'')',
    pg_temp.uid('U-ACC'))) ->> 'status', 'suspended', 'set-up: the passenger is suspended through the RPC');
select ok(not private.is_active_member(pg_temp.uid('U-ACC')), 'and is not an active member');
update public.trip_series set status = 'paused', paused_until = current_date + 5 where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.seats(), 'paused,paused', 'set-up: a driver''s pause pauses both seats');
update public.trip_series set status = 'active', paused_until = null where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.seats(), 'active,active', 'the resume brings back the suspended passenger''s seat too');
rollback to savepoint pause_resume;

-- A block between the pair still keeps the seat paused after the resume (the other seat comes back).
savepoint pause_resume_block;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
update public.trip_series set status = 'paused', paused_until = current_date + 5 where id = 'a2900000-0000-4000-8000-000000000001';
update public.trip_series set status = 'active', paused_until = null where id = 'a2900000-0000-4000-8000-000000000001';
select is(pg_temp.seats(), 'paused,active', 'a block between the pair keeps that seat paused after the resume');
rollback to savepoint pause_resume_block;

-- 03 §1.8 level 2: the passenger's series is held FOR NO KEY UPDATE after the call (a copy of S1 that this transaction never updated,
-- so that only the sanction can have locked it).
savepoint lock_mode;
create extension pgrowlocks with schema extensions;
insert into public.trip_series select (jsonb_populate_record(null::public.trip_series,
  to_jsonb(s) || '{"id": "a2900000-0000-4000-8000-0000000000f3"}'::jsonb)).* from public.trip_series as s
  where s.id = 'a2900000-0000-4000-8000-000000000001';
update public.series_bookings set series_id = 'a2900000-0000-4000-8000-0000000000f3' where id = 'a3700000-0000-4000-8000-000000000001';
select private.suspend_effects(pg_temp.uid('U-ACC'), 'infinity', now());
select ok((select l.modes @> array['For No Key Update'] and not l.modes && array['For Update']
    from extensions.pgrowlocks('public.trip_series') as l join public.trip_series as s on s.ctid = l.locked_row
    where s.id = 'a2900000-0000-4000-8000-0000000000f3'),
  'the passenger''s series is held FOR NO KEY UPDATE, not FOR UPDATE, after a ban');
rollback to savepoint lock_mode;

select ok(position('or s.id in (select sb.series_id from public.series_bookings' in p.prosrc) between 1
    and position('private.sanction_trips(p_uid, p_until)' in p.prosrc) - 1,
  'the series of the passenger''s seats are locked before the trips of the sanction')
from pg_proc as p where p.oid = 'private.suspend_effects(uuid, timestamptz, timestamptz)'::regprocedure;
select is(has_function_privilege('authenticated', 'private.suspend_effects(uuid, timestamptz, timestamptz)', 'execute'), false,
  'no member can call the sanction''s effects');

select * from finish();
rollback;
