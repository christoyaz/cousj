-- B43 part 5b, review round 1: the states a deletion meets on its tenth day that the foreign keys' SET NULL cannot cross unaided.
-- trips.driver_id and bookings.passenger_id are SET NULL, but two CHECKs allow a null only in some states: a trip with no driver
-- must be over (or just arrived, awaiting its contest window), a seat with no passenger must be ended. A contest keeps its mark by a
-- RESTRICT key, and a seat still active on an arrived trip would stay for the driver to mark. The completion has to cross them without
-- a raw constraint error. A seat under a contest keeps its passenger (a disputed seat must have one, 02 §6.4.5), so that member waits.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(13);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.refusal(p_sql text) returns text language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    execute p_sql;
    return 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  return v_state || ':' || v_message;
end;
$$;
create function pg_temp.flip(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.del(p_code text) returns text language sql volatile as $$
  select pg_temp.refusal(format('select svc.delete_account(%L, now() + interval ''11 days'')', pg_temp.uid(p_code)))
$$;

-- Both asked 5 days ago (not yet due), then T1 arrived (U-DRV drove it, U-ACC rode) and B1 is under the open contest DP1.
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '5 days'
  where user_id in (select user_id from tests.personas where code in ('U-ACC', 'U-DRV')) $q$);
select pg_temp.flip($q$ update public.trips set status = 'arrived', arrived_at = now() where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select pg_temp.flip($q$ update public.bookings set status = 'disputed', status_before_dispute = 'confirmed'
  where id = 'a3300000-0000-4000-8000-000000000001' $q$);
-- DP1 points at a mark of U-ACC's (a RESTRICT key from the contest to the mark).
insert into public.reliability_events (id, user_id, role, kind, trip_id, booking_id, status)
overriding system value
select 9000001, pg_temp.uid('U-ACC'), 'passenger', 'no_show', 'a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'disputed';
update public.disputes set reliability_event_id = 9000001 where id = 'a3800000-0000-4000-8000-0000000000d1';

savepoint s1;
-- 1. The driver of an arrived trip, on the tenth day.
select is(pg_temp.del('U-DRV'), 'ok', 'a driver whose trip has arrived is deleted, not refused by a constraint');
select is((select t.status::text || ':' || coalesce(t.driver_id::text, 'null') from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'arrived:null', 'their trip stays arrived with no driver');
-- 2. The rider whose seat is under the open contest waits for staff, whatever the day.
select is(pg_temp.del('U-ACC'), 'PT409:invalid_state', 'a passenger whose seat is disputed is refused, not left to a constraint error');
select is((select b.status::text || ':' || (b.passenger_id is not null)::text from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'disputed:true', 'their seat is untouched');
select is(private.deletion_ready(pg_temp.uid('U-ACC'), now() + interval '11 days'), false, 'and they are not ready');
rollback to savepoint s1;

savepoint s2;
-- 3. A seat still active on an arrived trip (no contest): ended with the member.
select pg_temp.flip($q$ update public.bookings set status = 'confirmed', status_before_dispute = null where id = 'a3300000-0000-4000-8000-000000000001' $q$);
update public.disputes set status = 'withdrawn' where id = 'a3800000-0000-4000-8000-0000000000d1';
select is(pg_temp.del('U-ACC'), 'ok', 'a passenger with a confirmed seat on an arrived trip is deleted');
select is((select b.status::text || ':' || coalesce(b.passenger_id::text, 'null') from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'cancelled_by_passenger:null', 'the seat is cancelled, with no passenger');
-- The withdrawn contest pointed at a mark of theirs by a RESTRICT key: it stays, without the mark.
select is((select d.status::text || ':' || coalesce(d.reliability_event_id::text, 'null') from public.disputes as d where d.id = 'a3800000-0000-4000-8000-0000000000d1'),
  'withdrawn:null', 'the withdrawn contest stays, without the mark of the deleted member');
select is((select count(*) from public.reliability_events as e where e.id = 9000001), 0::bigint, 'and the mark itself is gone');
rollback to savepoint s2;

savepoint s3;
select pg_temp.flip($q$ update public.bookings set status = 'boarded', boarded_at = now(), status_before_dispute = null where id = 'a3300000-0000-4000-8000-000000000001' $q$);
update public.disputes set status = 'withdrawn' where id = 'a3800000-0000-4000-8000-0000000000d1';
select is(pg_temp.del('U-ACC'), 'ok', 'a passenger who is on board of an arrived trip is deleted');
select is((select b.status::text || ':' || coalesce(b.passenger_id::text, 'null') from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'completed:null', 'the ride is completed, with no passenger');
rollback to savepoint s3;

savepoint s4;
-- 4. A purpose they had already withdrawn gets no second withdraw row.
insert into public.consents (user_id, purpose, action, text_version)
values (pg_temp.uid('U-DRV'), 'live_location', 'withdraw', 'live_location@v2');
select is(pg_temp.del('U-DRV'), 'ok', 'a driver with a withdrawn consent is deleted');
select is((select count(*) from public.consents as c where c.user_id = pg_temp.uid('U-DRV') and c.purpose = 'live_location' and c.action = 'withdraw'),
  1::bigint, 'and the purpose already withdrawn is not withdrawn again');
rollback to savepoint s4;

select * from finish();
rollback;
