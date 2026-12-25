-- B38 part 2b, the no-shows and the contests (design 03 §3.5 BK-7, BK-8, BK-12, BK-13; §3.11; §3.12; §3.13; §4.7
-- mark_absent, report_driver_no_show, open_contest, withdraw_contest; §6 trip-tick's job_close_contest_windows).
-- « Absent » from the pickup + 5 min (DL-1) and "driver didn't come" from the pickup + 15 min each end the seat (its
-- stop removed, private.release_booking), leave a pending no-show mark for 24 h and tell the marked side; the
-- opposite claim on the same seat opens a system dispute at once (BK-13); the marked side contests inside the
-- window (BK-12); the opener may withdraw; a window that closes with no contest confirms the mark. Recorded, no
-- money. T1 is moved in time as the owner. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(115);
set local search_path = "$user", public, extensions;

-- T1, its stops, bookings and request, moved so that T1 departs at p_dep (as the owner).
create function pg_temp.move_t1(p_dep timestamptz) returns void
language plpgsql as $$
declare
  d interval;
begin
  select p_dep - t.departure_at into d from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
  update public.trips set departure_at = departure_at + d, latest_arrival_at = latest_arrival_at + d,
    planned_arrival_at = planned_arrival_at + d, window_end_at = window_end_at + d,
    occurrence_date = ((departure_at + d) at time zone 'Asia/Beirut')::date
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.trip_stops set planned_eta_at = planned_eta_at + d, promised_at = promised_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.bookings set window_start_at = window_start_at + d, window_end_at = window_end_at + d
  where trip_id = 'a2800000-0000-4000-8000-000000000001';
  update public.ride_requests set expires_at = expires_at + d where trip_id = 'a2800000-0000-4000-8000-000000000001';
end;
$$;

-- Runs one statement as a persona and keeps its effects: 'ok', or '<SQLSTATE>:<message>' with nothing kept.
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
-- Puts rows back by hand between cases (as the owner, with the status triggers off: no transition writes this).
create function pg_temp.reset(p_sql text) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
-- The detail of the error a persona's statement raises (nothing kept).
create function pg_temp.detail_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql;
  exception when others then
    get stacked diagnostics v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v_detail::jsonb;
end;
$$;
create function pg_temp.t1() returns public.trips
language sql stable as $$ select * from public.trips where id = 'a2800000-0000-4000-8000-000000000001' $$;
create function pg_temp.b1() returns public.bookings
language sql stable as $$ select * from public.bookings where id = 'a3300000-0000-4000-8000-000000000001' $$;
create function pg_temp.re1(p_role text) returns public.reliability_events
language sql stable as $$ select * from public.reliability_events
  where booking_id = 'a3300000-0000-4000-8000-000000000001' and kind = 'no_show' and role::text = p_role $$;
create function pg_temp.notes(p_code text, p_type text) returns integer
language sql stable as $$ select count(*)::int from public.notifications as n join tests.personas as p
  on p.user_id = n.user_id where p.code = p_code and n.type = p_type $$;
-- DP1 (the matrix's planted contest on B1) goes first: this file opens B1's contests through the RPCs.
delete from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d1';

-- 1. The functions' shape (03 §1.1).
select has_function('public', f, f || ' exists')
from unnest(array['mark_absent', 'report_driver_no_show', 'open_contest', 'withdraw_contest']) as f;
select has_function('private', f, f || ' exists')
from unnest(array['open_dispute', 'conflicting_claim', 'job_close_contest_windows']) as f;
select is((select bool_and(p.prosecdef = (n.nspname = 'public' or p.proname like 'job\_%')
      and p.proconfig = array['search_path=""']) from pg_catalog.pg_proc as p
    join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('public', 'mark_absent'), ('public', 'report_driver_no_show'),
      ('public', 'open_contest'), ('public', 'withdraw_contest'), ('private', 'open_dispute'),
      ('private', 'conflicting_claim'), ('private', 'job_close_contest_windows'))), true,
  'the RPCs and the job are security definer, the inner steps run as their caller; all with an empty search_path');
select is(has_function_privilege(r, f, 'execute'), false, r || ' may not execute ' || f)
from unnest(array['anon', 'authenticated', 'service_role']) as r,
  unnest(array['private.conflicting_claim(uuid, text, uuid, uuid, timestamptz)',
    'private.job_close_contest_windows(timestamptz)']) as f;

-- 2. mark_absent (BK-7, DL-1): the driver, from B1's pickup (departure + 11 min) + 5 min.
select pg_temp.move_t1(now() - interval '10 minutes');
select matches(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000001')$$), '^PT409:too_early$', 'PT-PEN-01: « Absent » before it opens (the pickup + 5 min not reached): too_early');
select is((pg_temp.detail_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000001')$$) ->> 'opens_at')::timestamptz,
  (pg_temp.t1()).departure_at + interval '16 minutes', 'its detail.opens_at is the pickup + 5 min');
select pg_temp.move_t1(now() - interval '15 minutes 59 seconds');
select matches(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000001')$$), '^PT409:too_early$', 'RU-ABS: at pickup + 4 min 59 s: too_early');
select pg_temp.move_t1(now() - interval '16 minutes');
select matches(pg_temp.run_as('U-ACC', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000001')$$), '^PT404:not_found$', 'the passenger cannot mark it');
select matches(pg_temp.run_as('U-CXL', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000001')$$), '^PT404:not_found$', 'nor a co-passenger');
select is(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000001')$$), 'ok', 'RU-ABS: at pickup + 5 min 00 s the driver marks B1 absent');
select is((pg_temp.b1()).status::text, 'no_show', 'BK-7: B1 is a no-show');
select is((pg_temp.b1()).absent_marked_at, now(), 'absent_marked_at is the tap');
select is((pg_temp.t1()).status::text, 'in_progress', 'the clock advanced T1 first (TR-3)');
select is((pg_temp.t1()).seats_booked, 0::smallint, 'its seat is given back (release_booking)');
select is((select status::text from public.trip_stops where booking_id = 'a3300000-0000-4000-8000-000000000001'),
  'removed', 'its stop is removed');
select is((select count(*)::int from public.arrival_events where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and kind = 'absent_marked' and source = 'driver_tap' and actor_id = pg_temp.uid('U-DRV')), 1,
  'one absent_marked event, the driver''s tap');
select is((pg_temp.re1('passenger')).user_id, pg_temp.uid('U-ACC'), 'a no_show mark on U-ACC');
select is((pg_temp.re1('passenger')).status::text, 'pending', 'pending');
select is((pg_temp.re1('passenger')).contest_until, now() + interval '24 hours', 'contestable for 24 h');
select is(pg_temp.notes('U-ACC', 'noshow.marked'), 1, 'U-ACC is told noshow.marked');
select is(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000001')$$), 'ok', 'a replay is accepted');
select is((select count(*)::int from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000001'),
  1, 'and marks nothing more');
select matches(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000002')$$), '^PT409:invalid_state$', 'a second Absent (a new id): invalid_state');

-- 3. open_contest (BK-12): U-ACC contests the Absent.
select matches(pg_temp.run_as('U-DRV', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'passenger_no_show', 'i_was_there', null, 'c4000000-0000-4000-8000-000000000001')$$), '^PT403:forbidden$',
  'the driver cannot open the passenger''s contest: forbidden');
select matches(pg_temp.run_as('U-REQ', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'passenger_no_show', 'i_was_there', null, 'c4000000-0000-4000-8000-000000000001')$$), '^PT404:not_found$',
  'a stranger: not_found');
select matches(pg_temp.run_as('U-ACC', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'passenger_no_show', 'road_closure', null, 'c4000000-0000-4000-8000-000000000001')$$), '^PT400:invalid_input$',
  'a reason that does not fit the subject: invalid_input (05 M41)');
select matches(pg_temp.run_as('U-ACC', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'payment', 'other', null, 'c4000000-0000-4000-8000-000000000001')$$), '^PT400:invalid_input$',
  'payment comes with X6: invalid_input');
select matches(pg_temp.run_as('U-ACC', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'driver_no_show', 'i_was_there', null, 'c4000000-0000-4000-8000-000000000001')$$), '^PT403:forbidden$',
  'the driver''s subject from the passenger: forbidden');
-- limits.contests_per_week (08 §14.2; B47): the week's cap refuses the next contest.
savepoint contest_cap;
do $$ begin perform private.rl_hit('open_contest', pg_temp.uid('U-ACC')::text, 100, interval '7 days'); end $$;
update public.app_settings set value = '1' where key = 'limits.contests_per_week';
select is(pg_temp.run_as('U-ACC', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'passenger_no_show', 'i_was_there', null, 'c4000000-0000-4000-8000-0000000000f1')$$), 'PT429:rate_limited',
  'a contest past limits.contests_per_week: rate_limited');
rollback to savepoint contest_cap;
-- RU-CON (09 §4.7): 24 h from the mark. One second past is too late; a minute before the end is not.
update public.reliability_events set contest_until = now() - interval '1 second'
where booking_id = 'a3300000-0000-4000-8000-000000000001';
select matches(pg_temp.run_as('U-ACC', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'passenger_no_show', 'i_was_there', null, 'c4000000-0000-4000-8000-000000000009')$$), '^PT409:too_late$',
  'RU-CON: 24 h 00 min 01 s after the mark: too_late');
update public.reliability_events set contest_until = now() + interval '1 minute'
where booking_id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.run_as('U-ACC', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'passenger_no_show', 'i_was_there', 'I waited at the roundabout.', 'c4000000-0000-4000-8000-000000000001')$$),
  'ok', 'RU-CON: 23 h 59 min after the mark, U-ACC contests');
select is((select count(*)::int from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and status = 'open' and subject = 'passenger_no_show' and opened_by = pg_temp.uid('U-ACC')
    and opened_role = 'passenger' and against_user_id = pg_temp.uid('U-DRV') and reason_code = 'i_was_there'
    and reliability_event_id = (pg_temp.re1('passenger')).id
    and window_ends_at = (pg_temp.re1('passenger')).contest_until), 1, 'one open dispute, as 02 §6.8.2 lays it out');
-- The window as the mark gave it, for the steps below.
update public.reliability_events set contest_until = now() + interval '24 hours'
where booking_id = 'a3300000-0000-4000-8000-000000000001';
select is((pg_temp.b1()).status::text, 'disputed', 'BK-12: B1 is disputed');
select is((pg_temp.b1()).status_before_dispute::text, 'no_show', 'from no_show');
select is((pg_temp.re1('passenger')).status::text, 'disputed', 'the mark is frozen');
select is((select count(*)::int from public.arrival_events where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and kind = 'contest_opened' and source = 'passenger_tap'), 1, 'a contest_opened event');
select is(pg_temp.notes('U-DRV', 'contest.opened'), 1, 'the other side (U-DRV) is told contest.opened');
select is(pg_temp.notes('MOD', 'staff.contest_new') + pg_temp.notes('ADM', 'staff.contest_new'), 2,
  'staff are told staff.contest_new');
select is(pg_temp.run_as('U-ACC', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'passenger_no_show', 'i_was_there', 'I waited at the roundabout.', 'c4000000-0000-4000-8000-000000000001')$$),
  'ok', 'a replay of the same request id is accepted');
select is((select count(*)::int from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'), 1,
  'and opens nothing more');
select is((select c.hits from private.rate_limit_counters as c
    where c.action = 'open_contest@604800' and c.subject = pg_temp.uid('U-ACC')::text), 1,
  'one contest counted: the replay is not');
select matches(pg_temp.run_as('U-ACC', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'passenger_no_show', 'other', null, 'c4000000-0000-4000-8000-000000000002')$$), '^PT409:invalid_state$',
  'PT-PEN-02: a second contest on the booking: invalid_state (03 §4.7; design 08 first wrote `duplicate`, which is no error code)');

-- 4. withdraw_contest: the opener only.
select matches(pg_temp.run_as('U-DRV', format($$select public.withdraw_contest(%L)$$,
    (select id from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'))), '^PT403:forbidden$',
  'the other side, who reads it, cannot withdraw it: forbidden');
select matches(pg_temp.run_as('U-REQ', format($$select public.withdraw_contest(%L)$$,
    (select id from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'))), '^PT404:not_found$',
  'a stranger: not_found');
select is(pg_temp.run_as('U-ACC', format($$select public.withdraw_contest(%L)$$,
    (select id from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'))), 'ok',
  'the opener withdraws it');
select is((select status::text from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'),
  'withdrawn', 'withdrawn');
select is((pg_temp.b1()).status::text, 'no_show', 'B1 goes back to no_show');
select is((pg_temp.b1()).status_before_dispute, null, 'with no status_before_dispute');
select is((pg_temp.re1('passenger')).status::text, 'pending', 'the mark waits again (its window still open)');
select matches(pg_temp.run_as('U-ACC', format($$select public.withdraw_contest(%L)$$,
    (select id from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'))),
  '^PT409:invalid_state$', 'a withdrawn dispute cannot be withdrawn again');
select matches(pg_temp.run_as('U-ACC', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'passenger_no_show', 'other', null, 'c4000000-0000-4000-8000-000000000004')$$), '^PT409:invalid_state$',
  'one contest per mark: a withdrawn contest is not opened again (no repeat to the staff queue)');

-- 5. The window closes (03 §3.12): job_close_contest_windows confirms the pending mark at its contest_until.
select is(private.job_close_contest_windows(now() + interval '23 hours'), 0, 'inside the window nothing moves');
select is(private.job_close_contest_windows(now() + interval '24 hours'), 1, 'at its end the mark moves');
select is((pg_temp.re1('passenger')).status::text, 'confirmed', 'confirmed');
select is((pg_temp.re1('passenger')).resolved_at, now() + interval '24 hours', 'resolved_at is p_now');
select matches(pg_temp.run_as('U-ACC', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'passenger_no_show', 'other', null, 'c4000000-0000-4000-8000-000000000003')$$), '^PT409:',
  'a confirmed mark is not contested again');
select pg_temp.reset($$update public.reliability_events set status = 'pending', resolved_at = null,
  contest_until = now() where booking_id = 'a3300000-0000-4000-8000-000000000001'$$);
-- No row from pg_cron's own run may land between this call and the read of its job_runs row.
lock table private.job_runs in share mode;
select private.job_trip_tick(now());
select is((pg_temp.re1('passenger')).status::text, 'confirmed', 'the minute tick runs the window job');
select is((select r.error from private.job_runs as r where r.job = 'trip-tick' order by r.id desc limit 1), null,
  'with no error');

-- 6. A conflicting claim (BK-13): "driver didn't come" on the no-show B1 opens a system dispute at once.
select pg_temp.move_t1(now() - interval '30 minutes');
select matches(pg_temp.run_as('U-ACC', $$select public.report_driver_no_show('a3300000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000001')$$), '^PT409:invalid_state$',
  'on a no-show whose mark is confirmed: invalid_state (nothing left to dispute)');
select pg_temp.reset($$update public.reliability_events set status = 'pending', resolved_at = null,
  contest_until = now() + interval '1 day' where booking_id = 'a3300000-0000-4000-8000-000000000001'$$);
select is(pg_temp.run_as('U-ACC', $$select public.report_driver_no_show('a3300000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000001')$$), 'ok', 'on a no-show with a pending mark: accepted');
select is((pg_temp.b1()).status::text, 'disputed', 'B1 is disputed');
select is((select count(*)::int from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and status = 'open' and subject = 'conflicting_no_show' and opened_role = 'system' and opened_by is null), 1,
  'by a system conflicting_no_show dispute');
select is((pg_temp.re1('passenger')).status::text, 'disputed', 'the mark is frozen');
select is((select count(*)::int from public.arrival_events where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and kind = 'driver_no_show_reported' and source = 'passenger_tap'), 1, 'the claim is on the timeline');
select is((pg_temp.re1('driver')).status::text, 'disputed',
  'the claim is kept as the driver''s mark, disputed, for staff to confirm or void');
select is(pg_temp.notes('U-DRV', 'contest.opened'), 2, 'U-DRV is told');
select is(pg_temp.notes('U-ACC', 'contest.opened'), 0, 'not the caller, who has the reply');

-- 7. report_driver_no_show (BK-8) on a fresh seat: B1 put back as a confirmed seat with its stop.
delete from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001';
delete from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000001';
select pg_temp.reset($$update public.bookings set status = 'confirmed', status_before_dispute = null,
  absent_marked_at = null where id = 'a3300000-0000-4000-8000-000000000001'$$);
select pg_temp.reset($$update public.trip_stops set status = 'pending'
  where booking_id = 'a3300000-0000-4000-8000-000000000001'$$);
select pg_temp.reset($$update public.trips set seats_booked = 1 where id = 'a2800000-0000-4000-8000-000000000001'$$);
select pg_temp.move_t1(now() - interval '20 minutes');
select matches(pg_temp.run_as('U-ACC', $$select public.report_driver_no_show('a3300000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000002')$$), '^PT409:too_early$', 'the pickup + 15 min not reached: too_early');
select pg_temp.move_t1(now() - interval '30 minutes');
select matches(pg_temp.run_as('U-DRV', $$select public.report_driver_no_show('a3300000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000002')$$), '^PT404:not_found$', 'the driver cannot report itself');
select is(pg_temp.run_as('U-ACC', $$select public.report_driver_no_show('a3300000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000002')$$), 'ok', 'U-ACC reports the driver didn''t come');
select is((pg_temp.b1()).status::text, 'driver_no_show', 'BK-8: driver_no_show');
select is((pg_temp.b1()).driver_no_show_reported_at, now(), 'driver_no_show_reported_at is the tap');
select is((pg_temp.t1()).seats_booked, 0::smallint, 'the seat is given back');
select is((pg_temp.re1('driver')).user_id, pg_temp.uid('U-DRV'), 'a no_show mark on the driver');
select is((pg_temp.re1('driver')).status::text, 'pending', 'pending for 24 h');
select is(pg_temp.notes('U-DRV', 'driver_no_show.reported'), 1, 'U-DRV is told driver_no_show.reported');

-- 8. The opposite claim: « Absent » on the driver_no_show B1 opens the system dispute.
select is(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000009')$$), 'ok', '« Absent » on a driver_no_show seat: accepted');
select is((select count(*)::int from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and status = 'open' and subject = 'conflicting_no_show' and opened_role = 'system'), 1, 'a system dispute');
select is((pg_temp.b1()).status_before_dispute::text, 'driver_no_show', 'from driver_no_show');
select is((pg_temp.re1('driver')).status::text, 'disputed', 'the driver''s mark is frozen');
select is((pg_temp.re1('passenger')).status::text, 'disputed', 'the Absent is kept as U-ACC''s mark, disputed');
select is(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000009')$$), 'ok', 'its replay is accepted');
select is((select count(*)::int from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'), 1,
  'and opens nothing more');

-- 9. A boarded seat cannot be marked absent or reported (DL-1: not boarded).
select pg_temp.reset($$update public.bookings set status = 'boarded', status_before_dispute = null, boarded_at = now()
  where id = 'a3300000-0000-4000-8000-000000000001'$$);
select matches(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000010')$$), '^PT409:invalid_state$', 'Absent on a boarded seat: invalid_state');
select matches(pg_temp.run_as('U-ACC', $$select public.report_driver_no_show('a3300000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000010')$$), '^PT409:invalid_state$', 'nor reported: invalid_state');


-- 10. The driver's side (BK-12 mirror) on a fresh driver_no_show seat with a waiting mark.
delete from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001';
delete from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000001';
select pg_temp.reset($$update public.bookings set status = 'driver_no_show', status_before_dispute = null
  where id = 'a3300000-0000-4000-8000-000000000001'$$);
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until)
values (pg_temp.uid('U-DRV'), 'driver', 'no_show', 'a2800000-0000-4000-8000-000000000001',
  'a3300000-0000-4000-8000-000000000001', 'pending', now() - interval '1 minute');
select matches(pg_temp.run_as('U-DRV', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'driver_no_show', 'i_was_there', null, 'c6000000-0000-4000-8000-000000000001')$$), '^PT409:too_late$',
  'PT-PEN-03: a contest past contest_until (the job not run yet): too_late');
select is((pg_temp.detail_as('U-DRV', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'driver_no_show', 'i_was_there', null, 'c6000000-0000-4000-8000-000000000001')$$) ->> 'closed_at')::timestamptz,
  now() - interval '1 minute', 'its detail.closed_at is the window''s end');
update public.reliability_events set contest_until = now() + interval '1 day'
where booking_id = 'a3300000-0000-4000-8000-000000000001';
select matches(pg_temp.run_as('U-DRV', format($$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'driver_no_show', 'i_was_there', %L, 'c6000000-0000-4000-8000-000000000001')$$, repeat('a', 501))),
  '^PT400:invalid_input$', 'a note over 500 characters: invalid_input');
select matches(pg_temp.run_as('U-ACC', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'payment', 'other', null, 'c6000000-0000-4000-8000-000000000001')$$), '^PT400:invalid_input$',
  'payment comes with X6: invalid_input');
select is(pg_temp.run_as('U-DRV', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'driver_no_show', 'other_side_absent', null, 'c6000000-0000-4000-8000-000000000001')$$), 'ok',
  'the driver contests "didn''t come"');
select is((select count(*)::int from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'
    and status = 'open' and subject = 'driver_no_show' and opened_role = 'driver'
    and against_user_id = pg_temp.uid('U-ACC')), 1, 'against the passenger');
select is((pg_temp.b1()).status_before_dispute::text, 'driver_no_show', 'B1 disputed from driver_no_show');
select is(pg_temp.notes('U-ACC', 'contest.opened'), 2, 'U-ACC is told contest.opened (after section 8''s system dispute)');
select matches(pg_temp.run_as('U-DRV', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'driver_no_show', 'other', null, 'c6000000-0000-4000-8000-000000000001')$$), '^PT422:idempotency_key_reused$',
  'the same request id with other arguments: idempotency_key_reused');

-- 11. "Driver didn't come" once an arrival covers the seat (BK-8: no arrival event for this booking).
select pg_temp.reset($$update public.bookings set status = 'confirmed', status_before_dispute = null,
  driver_no_show_reported_at = null where id = 'a3300000-0000-4000-8000-000000000001'$$);
insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id)
values ('a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'arrived', 'driver_tap',
  pg_temp.uid('U-DRV'));
select matches(pg_temp.run_as('U-ACC', $$select public.report_driver_no_show('a3300000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000011')$$), '^PT409:invalid_state$', 'after an arrived event: invalid_state');

-- 12. The guards round 1 found untested: the order of too_early and the conflict, a waiting mark whose window has
-- passed, the trip-status guard, and a withdrawal after the window.
delete from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001';
delete from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000001';
select pg_temp.reset($$delete from public.arrival_events where booking_id = 'a3300000-0000-4000-8000-000000000001'
  and kind = 'arrived'$$);
select pg_temp.reset($$update public.bookings set status = 'driver_no_show', status_before_dispute = null
  where id = 'a3300000-0000-4000-8000-000000000001'$$);
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until)
values (pg_temp.uid('U-DRV'), 'driver', 'no_show', 'a2800000-0000-4000-8000-000000000001',
  'a3300000-0000-4000-8000-000000000001', 'pending', now() + interval '1 day');
select pg_temp.move_t1(now() - interval '10 minutes');
select matches(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000012')$$), '^PT409:too_early$',
  '« Absent » on a driver_no_show seat before the pickup + 5 min: too_early (before the conflict)');
select pg_temp.move_t1(now() - interval '30 minutes');
update public.reliability_events set contest_until = now() - interval '1 minute' where booking_id = 'a3300000-0000-4000-8000-000000000001';
select matches(pg_temp.run_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000013')$$), '^PT409:invalid_state$',
  'the waiting mark''s window has passed (the job not run yet): no conflict, invalid_state');
select is((select count(*)::int from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'), 0, 'and no dispute opens');

delete from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000001';
select pg_temp.reset($$update public.bookings set status = 'confirmed' where id = 'a3300000-0000-4000-8000-000000000001'$$);
select pg_temp.reset($$update public.trips set status = 'arrived' where id = 'a2800000-0000-4000-8000-000000000001'$$);
select is(pg_temp.detail_as('U-DRV', $$select public.mark_absent('a3300000-0000-4000-8000-000000000001',
    'c3000000-0000-4000-8000-000000000014')$$) ->> 'field', 'trip', '« Absent » once the trip has arrived: the trip guard');
select is(pg_temp.detail_as('U-ACC', $$select public.report_driver_no_show('a3300000-0000-4000-8000-000000000001',
    'c5000000-0000-4000-8000-000000000014')$$) ->> 'field', 'trip', 'nor reported: the trip guard');
select pg_temp.reset($$update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000001'$$);

select pg_temp.reset($$update public.bookings set status = 'no_show' where id = 'a3300000-0000-4000-8000-000000000001'$$);
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until)
values (pg_temp.uid('U-ACC'), 'passenger', 'no_show', 'a2800000-0000-4000-8000-000000000001',
  'a3300000-0000-4000-8000-000000000001', 'pending', now() + interval '1 day');
select is(pg_temp.run_as('U-ACC', $$select public.open_contest('a3300000-0000-4000-8000-000000000001',
    'passenger_no_show', 'other', null, 'c4000000-0000-4000-8000-000000000012')$$), 'ok', 'U-ACC contests again');
update public.reliability_events set contest_until = now() - interval '1 minute' where booking_id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.run_as('U-ACC', format($$select public.withdraw_contest(%L)$$,
    (select id from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001' and status = 'open'))), 'ok',
  'and withdraws it after the window');
select is((pg_temp.re1('passenger')).status::text, 'confirmed', 'the mark is confirmed at once');
select is((pg_temp.re1('passenger')).resolved_at, now(), 'resolved_at is the withdrawal');
select is((pg_temp.b1()).status::text, 'no_show', 'B1 goes back to no_show');

select * from finish();
rollback;
