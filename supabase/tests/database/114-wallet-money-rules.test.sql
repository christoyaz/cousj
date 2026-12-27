-- B85, extra X6 (design 03 §2, §3.10, §3.11, §3.12): the money rules for a late cancel, an absent passenger or driver and
-- a late arrival, over the hold of B84. Golden G2's price for two riders, 230, so the late fee and the half share are
-- 115. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(16);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.money(p_code text) returns text
language sql volatile as $$
  select coalesce(sum(a.balance_minor) filter (where a.kind = 'user_available'), 0) || '/'
    || coalesce(sum(a.balance_minor) filter (where a.kind = 'user_held'), 0)
  from wallet.wallet_accounts as a where a.owner_id = pg_temp.uid(p_code)
$$;
-- U-REQ accepts onto T1 from the pending request RQ1, as accept_ride_request books it.
create function pg_temp.book() returns void
language sql volatile as $$
  insert into public.bookings (trip_id, passenger_id, driver_id, ride_request_id, status, pickup_label, pickup_offset_s,
    window_start_at, window_end_at, edit_seq_seen, leg_duration_s)
  select t.id, pg_temp.uid('U-REQ'), t.driver_id, 'a3100000-0000-4000-8000-000000000001', 'confirmed',
    'Jounieh highway exit', 660, t.departure_at, t.window_end_at, t.edit_seq, 660
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
$$;
create function pg_temp.seat() returns uuid
language sql stable as $$
  select b.id from public.bookings as b where b.ride_request_id = 'a3100000-0000-4000-8000-000000000001'
$$;
create function pg_temp.hold() returns text
language sql volatile as $$
  select coalesce((select row(h.status, h.released_minor, h.returned_minor)::text from wallet.wallet_holds as h
    where h.booking_id = pg_temp.seat()), 'none')
$$;
create function pg_temp.due(p_after interval) returns integer
language sql volatile as $$ select private.job_release_due(now() + p_after) $$;
-- The seat completed and the trip arrived, written as the arrival leaves them.
create function pg_temp.arrive(p_price bigint, p_source public.arrival_source, p_late public.late_status default null)
returns void language plpgsql volatile as $$
begin
  set local session_replication_role = replica;
  update public.trips set status = 'arrived', started_at = now(), arrived_at = now(), late_status = p_late,
    late_by_s = case when p_late is not null then 600 end
  where id = 'a2800000-0000-4000-8000-000000000001';
  update public.bookings set status = 'completed', completed_at = now(), arrival_source = p_source,
    price_final_minor = p_price
  where id = pg_temp.seat();
  set local session_replication_role = origin;
end;
$$;

-- How a seat ended, and the mark that goes with it, written as the trip-day functions leave them.
create function pg_temp.end_seat(p_status public.booking_status, p_late boolean default false) returns void
language plpgsql volatile as $$
begin
  set local session_replication_role = replica;
  update public.bookings set status = p_status, late_cancel = p_late, status_before_dispute = case when p_status = 'disputed'
    then 'completed'::public.booking_status end, cancelled_at = case when p_status::text like 'cancelled%' then now() end
  where id = pg_temp.seat();
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.mark(p_kind public.reliability_kind, p_role text, p_status public.reliability_status,
  p_on_booking boolean default true) returns void
language plpgsql volatile as $$
begin
  set local session_replication_role = replica;
  delete from public.reliability_events where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = p_kind;
  insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until, minutes_late)
  values (case when p_role = 'driver' then pg_temp.uid('U-DRV') else pg_temp.uid('U-REQ') end,
    p_role::public.trip_role, p_kind, 'a2800000-0000-4000-8000-000000000001',
    case when p_on_booking then pg_temp.seat() end, p_status, now() + interval '1 day',
    case when p_kind = 'late_arrival' then 12 end);
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.late(p_seconds integer) returns void
language plpgsql volatile as $$
begin
  perform pg_temp.arrive(230, 'driver_tap', case when p_seconds > 900 then 'full' else 'half' end::public.late_status);
  set local session_replication_role = replica;
  update public.bookings set late_by_s = p_seconds where id = pg_temp.seat();
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.sides() returns text
language sql volatile as $$ select pg_temp.hold() || ' ' || pg_temp.money('U-REQ') || ' ' || pg_temp.money('U-DRV') $$;

update public.vehicle_models set l_per_100km = 15.6810 where slug = 'fixture-hatch';
update public.fuel_prices set status = 'superseded' where status = 'approved';
update public.fx_rates set status = 'superseded' where status = 'approved' and rate_lbp_per_usd = 90000;
select svc.ingest_fuel_price('2026-09-25', 2845000, 2863000, 2771000, repeat('c', 64));
update public.trips set base_distance_m = 20300, base_duration_s = 1320,
  vehicle_id = 'a5700000-0000-4000-8000-000000000001'
where id = 'a2800000-0000-4000-8000-000000000001';
update public.trips set peak_applied = true where id = 'a2800000-0000-4000-8000-000000000001';
update public.app_settings set value = 'true' where key = 'features.pricing';
update public.ride_requests set price_seen_minor = 230 where id = 'a3100000-0000-4000-8000-000000000001';
update public.profiles set is_demo = true where id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-REQ'));

update public.app_settings set value = 'true'::jsonb where key = 'wallet.enabled';
select pg_temp.book();
savepoint held;

-- A late cancel: half to the driver at once. An early one was B84's.
select pg_temp.end_seat('cancelled_by_passenger', true);
select is(pg_temp.due('0'), 1, 'a late cancel is settled at once');
select is(pg_temp.sides(), '(settled,115,115) 1885/0 2115/0', 'half each');

-- An absent passenger: the whole price once the mark is no longer contestable.
rollback to savepoint held;
select pg_temp.arrive(230, 'driver_tap');
select pg_temp.end_seat('no_show');
select pg_temp.mark('no_show', 'passenger', 'pending');
select is(pg_temp.due('25 hours'), 0, 'an absent passenger''s seat waits while the mark can be contested');
select pg_temp.mark('no_show', 'passenger', 'confirmed');
select is(pg_temp.due('25 hours'), 1, 'and is settled once the mark stands');
select is(pg_temp.sides(), '(settled,230,0) 1770/0 2230/0', 'the driver is paid in full');

-- An absent driver: everything back, once the mark stands.
rollback to savepoint held;
select pg_temp.end_seat('driver_no_show');
select pg_temp.mark('no_show', 'driver', 'pending');
select is(pg_temp.due('25 hours'), 0, 'a driver''s absence waits too');
select pg_temp.mark('no_show', 'driver', 'confirmed');
select is(pg_temp.due('25 hours'), 1, 'then it is settled');
select is(pg_temp.sides(), '(settled,0,230) 2000/0 2000/0', 'all of it goes back');

-- A late arrival: nothing moves while the driver may contest the mark.
rollback to savepoint held;
select pg_temp.late(600);
select pg_temp.mark('late_arrival', 'driver', 'pending', false);
select is(pg_temp.due('25 hours'), 0, 'a late arrival waits while its mark can be contested');
select pg_temp.mark('late_arrival', 'driver', 'confirmed', false);
select is(pg_temp.due('25 hours'), 1, 'then it is settled');
select is(pg_temp.sides(), '(settled,115,115) 1885/0 2115/0', 'half the price back');

rollback to savepoint held;
select pg_temp.late(901);
select pg_temp.mark('late_arrival', 'driver', 'confirmed', false);
select pg_temp.due('25 hours');
select is(pg_temp.sides(), '(settled,0,230) 2000/0 2000/0', 'over 15 minutes late, all of it back');

rollback to savepoint held;
select pg_temp.late(901);
select pg_temp.mark('late_arrival', 'driver', 'voided', false);
select pg_temp.due('25 hours');
select is(pg_temp.sides(), '(settled,230,0) 1770/0 2230/0', 'a mark the console removed costs the driver nothing');

-- A contest keeps the money.
rollback to savepoint held;
select pg_temp.arrive(230, 'driver_tap');
select pg_temp.end_seat('disputed');
select is(pg_temp.due('25 hours'), 0, 'a contested seat stays held');

-- A member who deletes their account settles by the same rules first (X6-7).
rollback to savepoint held;
select pg_temp.end_seat('cancelled_by_passenger', true);
select private.wallet_close_member(pg_temp.uid('U-REQ'));
select is(pg_temp.money('U-DRV'), '2115/0', 'the late fee is the driver''s before the account closes');
select is((select count(*)::integer from private.wallet_invariant_breaks()), 0, 'the books agree');

select * from finish();
rollback;
