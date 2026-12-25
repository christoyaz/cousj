-- B41 staff-alert gap, the older low (design 03 §3.12, 06 §12): the two contest alerts, staff.contest_new from
-- private.open_dispute (the no-shows) and from private.open_late_contest (a late arrival), choose their recipients the
-- way every staff check does (private.has_role: a member in good standing, no deletion scheduled, holding the role or
-- admin). A suspended or banned member who still holds a role row (a sanction does not delete it), and a member whose
-- deletion is scheduled, are told nothing; a moderator and an admin in good standing are, and a party to the contest
-- never is. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(17);
set local search_path = "$user", public, extensions;

create function pg_temp.run_as(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql;
    perform pg_catalog.set_config('role', 'postgres', true);
    return 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v_state || ':' || v_message;
end;
$$;
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

create temp table baseline as
select (select max(id) from public.arrival_events) as last_event,
  (select max(id) from public.reliability_events) as last_mark;
delete from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d1'; -- DP1, the matrix's planted contest

-- T1 in progress since 20 minutes (so a tap now is plain, 03 §3.9), B1 confirmed and its pickup code typed (the
-- passenger's Verified milestone, DL-19), the promise p_late_s seconds before now(); nothing the file wrote.
create function pg_temp.fresh(p_late_s integer) returns void
language plpgsql as $$
declare
  d interval;
begin
  set local session_replication_role = replica;
  delete from public.arrival_events where id > (select last_event from baseline) or (booking_id is null
    and kind = 'arrived' and trip_id = 'a2800000-0000-4000-8000-000000000001'); -- and AE1, the planted tap
  delete from public.reliability_events where id > (select last_mark from baseline);
  delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
  delete from public.notifications;
  update public.profiles set verified_at = null where id in (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
  update public.trip_stops set status = 'pending'
  where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'done';
  update public.bookings set status = 'confirmed', status_before_dispute = null, completed_at = null,
    arrival_source = null, late_by_s = null, boarded_at = null, at_pickup_at = null, pickup_code_at = now()
  where id = 'a3300000-0000-4000-8000-000000000001';
  select now() - interval '20 minutes' - t.departure_at into d from public.trips as t
  where t.id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set status = 'in_progress', started_at = now() - interval '20 minutes', boarding_at = null,
    arrived_at = null, completed_at = null, arrival_source = null, late_status = null, late_by_s = null,
    seats_booked = 1, departure_at = departure_at + d, planned_arrival_at = planned_arrival_at + d,
    window_end_at = window_end_at + d, occurrence_date = ((departure_at + d) at time zone 'Asia/Beirut')::date,
    latest_arrival_at = now() - pg_catalog.make_interval(secs => p_late_s)
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops set planned_eta_at = planned_eta_at + d, promised_at = promised_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.bookings set window_start_at = window_start_at + d, window_end_at = window_end_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.ride_requests set expires_at = expires_at + d where trip_id = 'a2800000-0000-4000-8000-000000000001';
  set local session_replication_role = origin;
end;
$$;
-- The driver's « Arrived » tap, now.
create function pg_temp.tap() returns text
language sql as $$ select pg_temp.run_as('U-DRV', $q$select public.report_arrival('a2800000-0000-4000-8000-000000000001',
  null, 'driver_tap', 'c6000000-0000-4000-8000-0000000000e1', null)$q$) $$;
create function pg_temp.contest(p_code text, p_reason text, p_note text, p_key text) returns text
language sql as $$ select pg_temp.run_as(p_code, format($q$select public.open_contest('a3300000-0000-4000-8000-000000000001',
  'late_arrival', %L, %L, %L)$q$, p_reason, p_note, p_key)) $$;
create function pg_temp.notes(p_code text, p_type text) returns integer
language sql stable as $$ select count(*)::int from public.notifications as n join tests.personas as p
  on p.user_id = n.user_id where p.code = p_code and n.type = p_type $$;

-- Staff. MOD (a moderator) and ADM (an admin) are in good standing (the fixture). U-SUS (suspended) and U-BAN (banned)
-- still hold a role row, as a sanction does not delete it; U-PAST is a moderator whose deletion is scheduled.
insert into public.user_roles (user_id, role, granted_by, reason) values
  (pg_temp.uid('U-SUS'), 'moderator', pg_temp.uid('ADM'), 'a suspended moderator, for the contest-alert tests'),
  (pg_temp.uid('U-BAN'), 'admin', pg_temp.uid('ADM'), 'a banned admin, for the contest-alert tests'),
  (pg_temp.uid('U-PAST'), 'moderator', pg_temp.uid('ADM'), 'a moderator whose deletion is scheduled');
update public.profile_private set deletion_requested_at = now() where user_id = pg_temp.uid('U-PAST');
-- U-ACC, the passenger who contests below, also holds a moderator role in good standing: a party is never told.
insert into public.user_roles (user_id, role, granted_by, reason)
values (pg_temp.uid('U-ACC'), 'moderator', pg_temp.uid('ADM'), 'a moderator who is a party to the contests');

-- 1. The control: the fixture's staff are in good standing, the others are not.
select is(private.has_role(pg_temp.uid('MOD'), 'moderator') and private.has_role(pg_temp.uid('ADM'), 'moderator'), true,
  'the moderator and the admin are in good standing');
select is(private.has_role(pg_temp.uid('U-SUS'), 'moderator') or private.has_role(pg_temp.uid('U-BAN'), 'moderator')
  or private.has_role(pg_temp.uid('U-PAST'), 'moderator'), false,
  'the suspended, the banned and the scheduled-for-deletion hold no staff power');

-- 2. A no-show contest (private.open_dispute): U-ACC against U-DRV on B1.
create temp table d1 as
select private.open_dispute('a3300000-0000-4000-8000-000000000001', 'passenger_no_show', pg_temp.uid('U-ACC'),
  'passenger', pg_temp.uid('U-DRV'), 'i_was_there', null, null, now() + interval '24 hours') as id;
select is((select count(*) from public.notifications as n where n.type = 'staff.contest_new'
    and n.dedupe_key like 'staff.contest_new:' || (select id from d1)::text || ':%' and n.user_id = pg_temp.uid('MOD')),
  1::bigint, 'no-show contest: the moderator in good standing is told');
select is((select count(*) from public.notifications as n where n.type = 'staff.contest_new'
    and n.dedupe_key like 'staff.contest_new:' || (select id from d1)::text || ':%' and n.user_id = pg_temp.uid('ADM')),
  1::bigint, 'no-show contest: the admin in good standing is told');
select is((select count(*) from public.notifications as n where n.type = 'staff.contest_new'
    and n.dedupe_key like 'staff.contest_new:' || (select id from d1)::text || ':%' and n.user_id = pg_temp.uid('U-SUS')),
  0::bigint, 'no-show contest: a suspended moderator is told nothing');
select is((select count(*) from public.notifications as n where n.type = 'staff.contest_new'
    and n.dedupe_key like 'staff.contest_new:' || (select id from d1)::text || ':%' and n.user_id = pg_temp.uid('U-BAN')),
  0::bigint, 'no-show contest: a banned admin is told nothing');
select is((select count(*) from public.notifications as n where n.type = 'staff.contest_new'
    and n.dedupe_key like 'staff.contest_new:' || (select id from d1)::text || ':%' and n.user_id = pg_temp.uid('U-PAST')),
  0::bigint, 'no-show contest: a moderator whose deletion is scheduled is told nothing');
select is((select count(*) from public.notifications as n where n.type = 'staff.contest_new'
    and n.dedupe_key like 'staff.contest_new:' || (select id from d1)::text || ':%'), 2::bigint,
  'no-show contest: exactly the two staff members in good standing');

select is((select count(*) from public.notifications as n where n.type = 'staff.contest_new'
    and n.user_id = pg_temp.uid('U-ACC')), 0::bigint, 'no-show contest: a party who holds a staff role is told nothing');

-- 3. A late-arrival contest (private.open_late_contest): the driver's tap, then the contest.
select pg_temp.fresh(901);
do $$ begin perform pg_temp.tap(); end $$;
select is(pg_temp.contest('U-DRV', 'accident_or_emergency', null, 'c6000000-0000-4000-8000-0000000000a1'), 'ok',
  'the driver contests the late arrival');
select is(pg_temp.notes('MOD', 'staff.contest_new'), 1, 'late contest: the moderator in good standing is told');
select is(pg_temp.notes('ADM', 'staff.contest_new'), 1, 'late contest: the admin in good standing is told');
select is(pg_temp.notes('U-ACC', 'staff.contest_new'), 0, 'late contest: a passenger of the trip who holds a staff role is told nothing');
select is(pg_temp.notes('U-SUS', 'staff.contest_new'), 0, 'late contest: a suspended moderator is told nothing');
select is(pg_temp.notes('U-BAN', 'staff.contest_new'), 0, 'late contest: a banned admin is told nothing');
select is(pg_temp.notes('U-PAST', 'staff.contest_new'), 0,
  'late contest: a moderator whose deletion is scheduled is told nothing');
select is((select count(*)::int from public.notifications as n where n.type = 'staff.contest_new'), 2,
  'late contest: exactly the two staff members in good standing');

select * from finish();
rollback;
