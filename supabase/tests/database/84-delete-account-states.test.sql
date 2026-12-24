-- B43 part 5b, review round 1: the states a deletion meets on its tenth day that the foreign keys' SET NULL cannot cross unaided.
-- trips.driver_id and bookings.passenger_id are SET NULL, but two CHECKs allow a null only in some states: a trip with no driver
-- must be over (or just arrived, awaiting its contest window), a seat with no passenger must be ended. A contest keeps its mark by a
-- RESTRICT key, and a seat still active on an arrived trip would stay for the driver to mark. The completion has to cross them without
-- a raw constraint error. A seat under a contest keeps its passenger (a disputed seat must have one, 02 §6.4.5), so that member waits.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(44);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.refusal(p_sql text) returns text language plpgsql as $$
declare
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    execute p_sql;
    return 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
  end;
  return v_state || ':' || v_message || ':' || case when v_detail like '{%' then coalesce(((v_detail::jsonb) ->> 'reason'), '') else '' end;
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

-- The report about U-DRV is closed here (an open one holds them back, section 7).
select pg_temp.flip($q$ update public.reports set status = 'dismissed', closed_at = now() where id = 'a3900000-0000-4000-8000-000000000001' $q$);

savepoint s1;
-- 1. The driver of an arrived trip, on the tenth day.
select is(pg_temp.del('U-DRV'), 'ok', 'a driver whose trip has arrived is deleted, not refused by a constraint');
select is((select t.status::text || ':' || coalesce(t.driver_id::text, 'null') from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'arrived:null', 'their trip stays arrived with no driver');
-- 2. The rider whose seat is under the open contest waits for staff, whatever the day.
select is(pg_temp.del('U-ACC'), 'PT409:invalid_state:seat_in_contest', 'a passenger whose seat is disputed is refused, not left to a constraint error');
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
select is((select a.diff ->> 'seats_cancelled' from private.audit_log as a where a.action = 'account.deleted' and a.entity_id = pg_temp.uid('U-ACC')::text),
  '1', 'and the audit row counts the seat the completion cancelled');
select is((select count(*) from public.reliability_events as e where e.id = 9000001), 0::bigint, 'and the mark itself is gone');
rollback to savepoint s2;

savepoint s3;
select pg_temp.flip($q$ update public.bookings set status = 'boarded', boarded_at = now(), status_before_dispute = null where id = 'a3300000-0000-4000-8000-000000000001' $q$);
select pg_temp.flip($q$ update public.trips set seats_booked = 1 where id = 'a2800000-0000-4000-8000-000000000001' $q$);
update public.disputes set status = 'withdrawn' where id = 'a3800000-0000-4000-8000-0000000000d1';
select is(pg_temp.del('U-ACC'), 'ok', 'a passenger who is on board of an arrived trip is deleted');
select is((select b.status::text || ':' || coalesce(b.passenger_id::text, 'null') from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'completed:null', 'the ride is completed, with no passenger');
select is((select (b.completed_at is not null)::text || ':' || coalesce(b.arrival_source::text, '-') from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'true:cron', 'at the time of the completion, by the system');
select is((select t.seats_booked::integer from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  0, 'and the trip no longer counts the seat');
rollback to savepoint s3;

savepoint s4;
-- 4. A purpose they had already withdrawn gets no second withdraw row.
insert into public.consents (user_id, purpose, action, text_version)
values (pg_temp.uid('U-DRV'), 'live_location', 'withdraw', 'live_location@v2');
select is(pg_temp.del('U-DRV'), 'ok', 'a driver with a withdrawn consent is deleted');
select is((select count(*) from public.consents as c where c.user_id = pg_temp.uid('U-DRV') and c.purpose = 'live_location' and c.action = 'withdraw'),
  1::bigint, 'and the purpose already withdrawn is not withdrawn again');
rollback to savepoint s4;

savepoint s5;
-- 5. A mark still open to contest: the passenger of a seat with a pending mark waits (the driver's later contest needs them),
-- and so does the driver of the trip (the passenger's counter-claim needs them), for the contest window only.
select pg_temp.flip($q$ update public.bookings set status = 'driver_no_show', status_before_dispute = null where id = 'a3300000-0000-4000-8000-000000000001' $q$);
update public.disputes set status = 'withdrawn' where id = 'a3800000-0000-4000-8000-0000000000d1';
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status, contest_until)
values (pg_temp.uid('U-DRV'), 'driver', 'no_show', 'a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001', 'pending', now() + interval '1 day');
select is(pg_temp.del('U-ACC'), 'PT409:invalid_state:mark_pending', 'a passenger whose seat carries a mark still open to contest waits');
select is(private.deletion_ready(pg_temp.uid('U-ACC'), now() + interval '11 days'), false, 'and is not ready');
select is(pg_temp.del('U-DRV'), 'PT409:invalid_state:mark_pending', 'so does the driver of the trip');
update public.reliability_events set status = 'confirmed' where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'pending';
select is(pg_temp.del('U-ACC'), 'ok', 'once the mark is confirmed the passenger goes');
rollback to savepoint s5;

savepoint s6;
-- 6. The same on a trip the driver interrupted (cancelled) after marking the seat a no-show: the passenger's counter-claim still needs the driver.
select pg_temp.flip($q$ update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select pg_temp.flip($q$ update public.bookings set status = 'no_show', status_before_dispute = null where id = 'a3300000-0000-4000-8000-000000000001' $q$);
update public.disputes set status = 'withdrawn' where id = 'a3800000-0000-4000-8000-0000000000d1';
update public.reliability_events set status = 'pending', contest_until = now() + interval '1 day'
where kind = 'no_show' and user_id = pg_temp.uid('U-ACC') and booking_id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.del('U-DRV'), 'PT409:invalid_state:mark_pending', 'the driver of an interrupted trip with a mark still open waits');
select is(pg_temp.del('U-ACC'), 'PT409:invalid_state:mark_pending', 'and so does the passenger marked a no-show');
update public.reliability_events set status = 'voided' where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'pending';
select is(pg_temp.del('U-DRV'), 'ok', 'both go once the mark is decided');
rollback to savepoint s6;

savepoint s7;
select vault.create_secret('fictitious-test-key-b43', 'ban_hash_key', 'B43 pgTAP only; rolled back');
-- 7. A running suspension and an open report hold the completion back until the tenth day, not beyond it (the student, 24 Dec 2026).
-- A suspension that outlasts the tenth day leaves a one-way code of the identity (the ban's keyed hash) until it ends, so the member
-- cannot come back as a fresh, active account in the meantime; a report still open then stays for staff, with no target id.
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '5 days'
  where user_id = (select user_id from tests.personas where code = 'U-SUS') $q$);
select is(pg_temp.refusal(format('select svc.delete_account(%L, now() + interval ''3 days'')', pg_temp.uid('U-SUS'))),
  'PT409:invalid_state:suspended', 'a member under a running suspension waits, before the tenth day');
select is(private.deletion_ready(pg_temp.uid('U-SUS'), now() + interval '3 days'), false, 'and is not ready');
select is(pg_temp.refusal(format('select svc.delete_account(%L, now() + interval ''6 days'')', pg_temp.uid('U-SUS'))), 'ok',
  'on the tenth day (the suspension has a day left) they go');
select is((select count(*) from private.banned_subjects as b
    where b.subject_hash = private.subject_hash('11111111-1111-4111-8111-111111111111', '0d000000-0000-4000-8000-000000000008')
      and b.until is not null and b.until > now() + interval '6 days' and b.until < now() + interval '8 days'), 1::bigint,
  'and a code of their identity is kept until the suspension ends');
rollback to savepoint s7;

savepoint s8;
select vault.create_secret('fictitious-test-key-b43', 'ban_hash_key', 'B43 pgTAP only; rolled back');
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '5 days'
  where user_id = (select user_id from tests.personas where code = 'U-SUS') $q$);
select is(pg_temp.refusal(format('select svc.delete_account(%L, now() + interval ''8 days'')', pg_temp.uid('U-SUS'))), 'ok',
  'a member whose suspension has ended goes');
select is((select count(*) from private.banned_subjects as b
    where b.subject_hash = private.subject_hash('11111111-1111-4111-8111-111111111111', '0d000000-0000-4000-8000-000000000008')), 0::bigint, 'and no code is kept');
rollback to savepoint s8;

savepoint s9;
select vault.create_secret('fictitious-test-key-b43', 'ban_hash_key', 'B43 pgTAP only; rolled back');
update public.disputes set status = 'withdrawn' where id = 'a3800000-0000-4000-8000-0000000000d1';
select pg_temp.flip($q$ update public.reports set status = 'in_review', closed_at = null where id = 'a3900000-0000-4000-8000-000000000001' $q$);
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '5 days'
  where user_id = pg_temp.uid('U-DRV') $q$);
select is(pg_temp.refusal(format('select svc.delete_account(%L, now() + interval ''3 days'')', pg_temp.uid('U-DRV'))),
  'PT409:invalid_state:open_report', 'a member with an open report against them waits, before the tenth day');
select is(private.deletion_ready(pg_temp.uid('U-DRV'), now() + interval '3 days'), false, 'and is not ready');
select is(pg_temp.del('U-DRV'), 'ok', 'after the tenth day they go, and the report stays for staff');
select is((select count(*) from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001' and r.target_user_id is null and r.status = 'in_review'),
  1::bigint, 'with no target id');
rollback to savepoint s9;

savepoint s10;
select vault.create_secret('fictitious-test-key-b43', 'ban_hash_key', 'B43 pgTAP only; rolled back');
-- 10. Boundaries and corners of the hold (review of the 24 Dec rework).
-- (a) a suspension that ended but is still on the profile, before the tenth day, holds nothing.
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '5 days'
  where user_id = (select user_id from tests.personas where code = 'U-SUS') $q$);
select pg_temp.flip($q$ update public.profile_private set suspended_until = now() + interval '1 day'
  where user_id = (select user_id from tests.personas where code = 'U-SUS') $q$);
select is(private.deletion_held(pg_temp.uid('U-SUS'), now() + interval '2 days'), null,
  'a suspension that ended (still on the profile) holds nothing before the tenth day');
select is(private.deletion_held(pg_temp.uid('U-SUS'), now() + interval '12 hours'), 'suspended', 'a running one holds, before the tenth day');
select pg_temp.flip($q$ update public.profile_private set suspended_until = now() + interval '7 days'
  where user_id = (select user_id from tests.personas where code = 'U-SUS') $q$);
-- (c) the exact moment of the tenth day: nothing holds any more.
select is(private.deletion_held(pg_temp.uid('U-SUS'), now() - interval '5 days' + interval '10 days'), null, 'at the tenth day exactly nothing holds');
select is(private.deletion_held(pg_temp.uid('U-SUS'), now() - interval '5 days' + interval '10 days' - interval '1 second'), 'suspended',
  'and a second before it, the suspension still holds');
-- (b) every report state that is not closed holds.
select pg_temp.flip($q$ update public.reports set status = 'open', closed_at = null where id = 'a3900000-0000-4000-8000-000000000001' $q$);
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() where user_id = pg_temp.uid('U-DRV') $q$);
select is(private.deletion_held(pg_temp.uid('U-DRV'), now()), 'open_report', 'an open report holds');
select pg_temp.flip($q$ update public.reports set status = 'escalated' where id = 'a3900000-0000-4000-8000-000000000001' $q$);
select is(private.deletion_held(pg_temp.uid('U-DRV'), now()), 'open_report', 'an escalated report holds');
select pg_temp.flip($q$ update public.reports set status = 'dismissed', closed_at = now() where id = 'a3900000-0000-4000-8000-000000000001' $q$);
select is(private.deletion_held(pg_temp.uid('U-DRV'), now()), null, 'a closed report holds nothing');
-- (e) a code that already stands (a ban) is left as it is: no end date is written over it.
insert into private.banned_subjects (subject_hash, action_id)
  values (private.subject_hash('11111111-1111-4111-8111-111111111111', '0d000000-0000-4000-8000-000000000008'), gen_random_uuid());
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '10 days'
  where user_id = (select user_id from tests.personas where code = 'U-SUS') $q$);
select is(pg_temp.refusal(format('select svc.delete_account(%L, now())', pg_temp.uid('U-SUS'))), 'ok', 'a member with a ban code on file goes');
select is((select b.until from private.banned_subjects as b
    where b.subject_hash = private.subject_hash('11111111-1111-4111-8111-111111111111', '0d000000-0000-4000-8000-000000000008')), null,
  'and the ban code keeps no end date');
rollback to savepoint s10;

savepoint s11;
-- A member whose suspension runs past the tenth day but who has no identity on file cannot go (no code could be kept).
select vault.create_secret('fictitious-test-key-b43', 'ban_hash_key', 'B43 pgTAP only; rolled back');
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '10 days'
  where user_id = (select user_id from tests.personas where code = 'U-SUS') $q$);
select pg_temp.flip($q$ delete from private.identity_links where user_id = (select user_id from tests.personas where code = 'U-SUS') $q$);
select is(pg_temp.refusal(format('select svc.delete_account(%L, now())', pg_temp.uid('U-SUS'))), 'PT409:invalid_state:identity_missing',
  'a running suspension and no identity: the deletion waits');
rollback to savepoint s11;

-- The widened CHECK stays narrow: a trip in progress (or any state but arrived and the final ones) still has its driver.
select pg_temp.flip($q$ update public.trips set status = 'in_progress', started_at = now() where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select is(pg_temp.refusal($q$ update public.trips set driver_id = null where id = 'a2800000-0000-4000-8000-000000000002' $q$),
  '23514:new row for relation "trips" violates check constraint "trips_driver_chk":', 'a trip in progress still needs its driver');

select * from finish();
rollback;
