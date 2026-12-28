-- B85, extra X6 (design 03 §3.10, §3.12; 06 AC-9): a contest over held money is decided by an admin, and a late
-- arrival's cut is booked as a late-arrival refund. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(11);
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
-- Who may decide a contest, tried as the resolution writes it: the caller's claims, the table's own update.
create function pg_temp.decide(p_code text, p_dispute uuid) returns text
language plpgsql as $$
declare
  v text := 'decided';
begin
  if p_code is not null then
    perform tests.authenticate_as(p_code);
    reset role;
  end if;
  begin
    update public.disputes set status = 'decided', decision = 'void', resolved_by = pg_temp.uid('ADM'),
      resolved_at = now(), resolution_reason = 'A test decision.'
    where id = p_dispute;
  exception when others then
    get stacked diagnostics v = message_text;
  end;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.contest(p_subject public.dispute_subject, p_on_booking boolean default true) returns uuid
language plpgsql as $$
declare
  v_id uuid;
begin
  set local session_replication_role = replica;
  insert into public.disputes (subject, trip_id, booking_id, opened_by, opened_role, against_user_id, reason_code, note,
    window_ends_at, status)
  select p_subject, t.id, case when p_on_booking then pg_temp.seat() end,
    case when p_on_booking then pg_temp.uid('U-REQ') else t.driver_id end,
    (case when p_on_booking then 'passenger' else 'driver' end)::public.dispute_opener,
    case when p_on_booking then t.driver_id else pg_temp.uid('U-REQ') end, 'other', 'I was there.',
    now() + interval '1 day', 'open'
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
  returning id into v_id;
  set local session_replication_role = origin;
  return v_id;
end;
$$;
create function pg_temp.kind() returns text
language sql volatile as $$
  select j.kind::text from wallet.wallet_journals as j
  join wallet.wallet_holds as h on j.idempotency_key = 'settle:' || h.id::text
  where h.booking_id = pg_temp.seat()
$$;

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

-- Over held money, a contest is an admin's to decide (06 AC-9).
select pg_temp.arrive(230, 'driver_tap');
select pg_temp.end_seat('disputed');
select pg_temp.contest('passenger_no_show') as d \gset
select is(pg_temp.decide('MOD', :'d'), 'forbidden', 'a moderator may not decide over held money');
select is(pg_temp.decide('ADM', :'d'), 'decided', 'an admin may');
rollback to savepoint held;
select pg_temp.contest('late_arrival', false) as d \gset
select is(pg_temp.decide('MOD', :'d'), 'forbidden', 'nor a late-arrival contest while a seat of the trip is held');
select is(pg_temp.decide(null, :'d'), 'decided', 'a decision with no member behind it is the system''s');
rollback to savepoint held;
select pg_temp.contest('passenger_no_show') as d \gset
select private.wallet_settle(h.id, 0, null) from wallet.wallet_holds as h where h.booking_id = pg_temp.seat();
select is(pg_temp.decide('MOD', :'d'), 'decided', 'with nothing held a moderator decides as before');

-- The books name a late refund (03 §3.10, step 4).
rollback to savepoint held;
select pg_temp.late(600);
select pg_temp.mark('late_arrival', 'driver', 'confirmed', false);
select pg_temp.due('25 hours');
select is(pg_temp.kind(), 'late_arrival_refund', 'half back for a late arrival');
rollback to savepoint held;
select pg_temp.late(901);
select pg_temp.mark('late_arrival', 'driver', 'confirmed', false);
select pg_temp.due('25 hours');
select is(pg_temp.kind(), 'late_arrival_refund', 'all of it back for a very late one');
rollback to savepoint held;
select pg_temp.late(600);
select pg_temp.mark('late_arrival', 'driver', 'voided', false);
select pg_temp.due('25 hours');
select is(pg_temp.kind(), 'release', 'a removed mark is a plain release');
rollback to savepoint held;
select pg_temp.arrive(230, 'driver_tap');
set local session_replication_role = replica;
update public.bookings set late_by_s = 200 where id = pg_temp.seat();
set local session_replication_role = origin;
select pg_temp.contest('passenger_no_show') as d \gset
update public.disputes set status = 'decided', decision = 'both_void', resolved_by = pg_temp.uid('ADM'), resolved_at = now(),
  resolution_reason = 'A test decision.' where id = :'d';
select pg_temp.due('25 hours');
select is(pg_temp.kind(), 'hold_return', 'a contest won, on a seat inside the grace, is a plain return');
rollback to savepoint held;
select pg_temp.arrive(200, 'driver_tap');
select pg_temp.due('25 hours');
select is(pg_temp.kind(), 'release', 'and so is a fuller car''s lower price');
select is((select count(*)::integer from private.wallet_invariant_breaks()), 0, 'the books agree');

select * from finish();
rollback;
