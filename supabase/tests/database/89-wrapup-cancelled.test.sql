-- B38, a trip that was interrupted still gives its marked seats the wrap-up, so the contest stays reachable (03 §3.12,
-- the 24 h contest; 05 M40, M41; the trip day audit of 24 Dec 2026, fault 10). Before: get_trip_wrap_up refused every
-- cancelled trip, so a passenger marked absent (or a driver marked « didn't come ») lost the sheet that offers the
-- contest when the trip was then interrupted, although `open_contest` has no status check and the window runs 24 h.
-- Now a cancelled trip answers only for seats that carry a no-show mark, and only to those who may read them (the
-- driver: every marked seat with its rider; a passenger: their own marked seat); a cancelled trip with no mark
-- visible to the caller is still invalid_state. Nothing else a cancelled trip showed changes. Fictitious people only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(23);
set local search_path = "$user", public, extensions;
-- The fixtures are moved by hand below (as the owner), past the transition triggers; the reads need none of them.
set local session_replication_role = replica;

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
create function pg_temp.result_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  execute p_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v;
end;
$$;
create function pg_temp.wrap(p_code text) returns jsonb
language sql as $$
  select pg_temp.result_as(p_code, $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$)
$$;
create function pg_temp.seat_ids(p_wrap jsonb) returns text[]
language sql immutable as $$
  select coalesce(array_agg(b ->> 'booking_id' order by b ->> 'booking_id'), '{}') from jsonb_array_elements(p_wrap -> 'bookings') as b
$$;

-- T1 was running and B1 (U-ACC) was marked absent by the driver; then the driver interrupted the trip.
update public.trips set status = 'cancelled', cancelled_at = now(), cancelled_by = 'member',
  cancel_reason_code = 'interrupted', arrived_at = null
where id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set status = 'no_show', completed_at = null, arrival_source = null, boarded_at = null,
  absent_marked_at = now()
where id = 'a3300000-0000-4000-8000-000000000001';
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until, created_at)
select u.user_id, 'passenger', 'no_show', 'a2800000-0000-4000-8000-000000000001',
  'a3300000-0000-4000-8000-000000000001', 'pending', now() + interval '23 hours', now()
from tests.personas as u where u.code = 'U-ACC';

select is(pg_temp.wrap('U-ACC') ->> 'trip_status', 'cancelled', 'the marked passenger reads the cancelled trip''s wrap-up');
select is(pg_temp.seat_ids(pg_temp.wrap('U-ACC')), array['a3300000-0000-4000-8000-000000000001'], 'with their own seat only');
select is(pg_temp.wrap('U-ACC') #>> '{bookings,0,no_show,by}', 'passenger', 'and the mark, so the sheet can offer the contest');
select ok((pg_temp.wrap('U-ACC') #>> '{bookings,0,no_show,contest_until}')::timestamptz > now() + interval '22 hours',
  'with the contest window');
select is(pg_temp.seat_ids(pg_temp.wrap('U-DRV')), array['a3300000-0000-4000-8000-000000000001'], 'the driver reads the marked seat too');
select is(pg_temp.wrap('U-DRV') #>> '{bookings,0,rider,first_name}', (select p.first_name from public.profiles as p
  where p.id = (select user_id from tests.personas where code = 'U-ACC')), 'with its rider');

-- A seat the interruption cancelled (or disputed) carries no mark: nothing to contest, nothing shown.
update public.bookings set status = 'cancelled_by_driver', cancelled_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.run_as('U-ACC', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT404:not_found', 'a seat the interruption cancelled has no wrap-up (as before: not a live seat)');
select is(pg_temp.run_as('U-DRV', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT409:invalid_state', 'and a cancelled trip with no marked seat stays invalid_state for its driver');
update public.bookings set status = 'disputed', status_before_dispute = 'boarded', cancelled_at = null where id = 'a3300000-0000-4000-8000-000000000001';
delete from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000001' and kind = 'no_show';
select is(pg_temp.run_as('U-ACC', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT409:invalid_state', 'a seat under a system dispute (no mark) gets no wrap-up of a cancelled trip');

-- A mark on a seat the caller may not read stays unread: another passenger, and a block between the two.
update public.bookings set status = 'no_show', status_before_dispute = null where id = 'a3300000-0000-4000-8000-000000000001';
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until, created_at)
select u.user_id, 'passenger', 'no_show', 'a2800000-0000-4000-8000-000000000001',
  'a3300000-0000-4000-8000-000000000001', 'pending', now() + interval '23 hours', now()
from tests.personas as u where u.code = 'U-ACC';
select is(pg_temp.run_as('U-REQ', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT404:not_found', 'an unrelated member still gets not_found');
insert into public.blocks (blocker_id, blocked_id)
select a.user_id, d.user_id from tests.personas as a, tests.personas as d where a.code = 'U-ACC' and d.code = 'U-DRV';
select is(pg_temp.run_as('U-ACC', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT404:not_found', 'a block between the passenger and the driver hides it both ways (DM-7)');
select is(pg_temp.run_as('U-DRV', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT409:invalid_state', 'and the driver''s list leaves the blocked rider out: no marked seat left to read');
delete from public.blocks;

-- A second seat (U-CXL's B2, brought back to life as the fixture): each passenger reads only their own marked seat and
-- the driver reads every marked seat; a seat that carries no mark is left out for everyone.
create function pg_temp.seat2(p_status text, p_mark_role text, p_mark_status text) returns void
language plpgsql as $$
begin
  delete from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000002';
  update public.bookings set status = p_status::public.booking_status, cancelled_at = null,
    status_before_dispute = case when p_status = 'disputed' then 'boarded'::public.booking_status end,
    completed_at = case when p_status = 'completed' then now() end,
    arrival_source = case when p_status = 'completed' then 'driver_tap'::public.arrival_source end
  where id = 'a3300000-0000-4000-8000-000000000002';
  if p_mark_role is not null then
    insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until, created_at)
    select u.user_id, p_mark_role::public.trip_role, 'no_show', 'a2800000-0000-4000-8000-000000000001',
      'a3300000-0000-4000-8000-000000000002', p_mark_status::public.reliability_status, now() + interval '23 hours', now()
    from tests.personas as u where u.code = case when p_mark_role = 'passenger' then 'U-CXL' else 'U-DRV' end;
  end if;
end;
$$;
select pg_temp.seat2('no_show', 'passenger', 'pending');
select is(pg_temp.seat_ids(pg_temp.wrap('U-ACC')), array['a3300000-0000-4000-8000-000000000001'],
  'two marked seats: the first passenger reads only their own');
select is(pg_temp.seat_ids(pg_temp.wrap('U-CXL')), array['a3300000-0000-4000-8000-000000000002'],
  'and the second only theirs');
select is(pg_temp.seat_ids(pg_temp.wrap('U-DRV')),
  array['a3300000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000002'], 'while the driver reads both');
select pg_temp.seat2('disputed', null, null);
select is(pg_temp.seat_ids(pg_temp.wrap('U-DRV')), array['a3300000-0000-4000-8000-000000000001'],
  'a second seat under a system dispute with no mark is left out of the driver''s list');
select is(pg_temp.run_as('U-CXL', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT409:invalid_state', 'and its passenger has nothing to read');
select pg_temp.seat2('disputed', 'passenger', 'disputed');
select is(pg_temp.wrap('U-CXL') #>> '{bookings,0,no_show,status}', 'disputed',
  'a marked seat whose contest is open reads, with the mark disputed');
select pg_temp.seat2('driver_no_show', 'driver', 'pending');
select is(pg_temp.wrap('U-CXL') #>> '{bookings,0,no_show,by}', 'driver', 'a driver''s no-show mark on a seat reads for its passenger');
select is(pg_temp.seat_ids(pg_temp.wrap('U-DRV')),
  array['a3300000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000002'], 'and for the driver');
-- A seat that was decided after the contest (disputed, then resolved to completed, its mark voided) still carries the
-- mark: the gate and the list use the same statuses, so the driver's answer never depends on another seat.
delete from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000001';
update public.bookings set status = 'confirmed', status_before_dispute = null where id = 'a3300000-0000-4000-8000-000000000001';
select pg_temp.seat2('completed', 'passenger', 'voided');
select is(pg_temp.seat_ids(pg_temp.wrap('U-DRV')), array['a3300000-0000-4000-8000-000000000002'],
  'a resolved seat with a voided mark reads for the driver, and the unmarked first seat stays out');
select is(pg_temp.seat_ids(pg_temp.wrap('U-CXL')), array['a3300000-0000-4000-8000-000000000002'], 'and for its own passenger');
-- back to the first seat only, for what follows
delete from public.reliability_events where booking_id = 'a3300000-0000-4000-8000-000000000002';
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() - interval '1 hour',
  completed_at = null, arrival_source = null where id = 'a3300000-0000-4000-8000-000000000002';
update public.bookings set status = 'no_show' where id = 'a3300000-0000-4000-8000-000000000001';
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until, created_at)
select u.user_id, 'passenger', 'no_show', 'a2800000-0000-4000-8000-000000000001',
  'a3300000-0000-4000-8000-000000000001', 'pending', now() + interval '23 hours', now()
from tests.personas as u where u.code = 'U-ACC';

-- The other states are unchanged: a scheduled trip is still invalid_state, marked seat or not.
update public.trips set status = 'scheduled', cancelled_at = null, cancelled_by = null, cancel_reason_code = null
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.run_as('U-ACC', $q$select public.get_trip_wrap_up('a2800000-0000-4000-8000-000000000001')$q$),
  'PT409:invalid_state', 'a scheduled trip still has no wrap-up, marked seat or not');

select * from finish();
rollback;
