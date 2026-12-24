-- B13a (design 03 §3.20): a claim skips a reminder that no longer applies. A retried push can be claimed long
-- after its time: a reminder more than 10 minutes late, or for a seat or a time that changed since, is set
-- cancelled instead of sent. Other pushes are retried as before. Fictitious personas only; all rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(18);
set local search_path = "$user", public, extensions;

delete from public.push_tokens;
insert into public.push_tokens (user_id, token, platform, app_version)
select p.user_id, 'ExponentPushToken[late-' || p.code || ']', 'android', '1.0.0'
from tests.personas as p where p.code in ('U-ACC', 'U-DRV');

create function pg_temp.uid(p_code text) returns uuid language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- The reminders the job writes when the pick-up is p_lead from now, p_mins before it, for one persona only.
create function pg_temp.remind(p_lead interval, p_mins integer, p_code text) returns void language plpgsql as $$
begin
  delete from private.notification_outbox;
  delete from public.notifications where type like 'reminder.%';
  update public.trip_stops set promised_at = now() + p_lead where booking_id = 'a3300000-0000-4000-8000-000000000001';
  update public.trips set departure_at = now() + p_lead - interval '5 minutes', latest_arrival_at = now() + p_lead + interval '1 hour'
  where id = 'a2800000-0000-4000-8000-000000000001';
  perform private.job_enqueue_reminders(now() + p_lead
    - case when p_code = 'U-DRV' then interval '5 minutes' else interval '0' end - make_interval(mins => p_mins));
  delete from private.notification_outbox
  where event_type <> 'reminder.t' || p_mins or recipient_id <> pg_temp.uid(p_code); -- null: both
end $$;

create function pg_temp.claimed() returns text language sql as $$
  select coalesce(string_agg(c.value ->> 'type', ','), '') from jsonb_array_elements(svc.outbox_claim(100)) as c
$$;
-- The claimed row's role, and whether its trip_at is the trip's departure (B34's part of the claim).
create function pg_temp.claimed_trip() returns text language sql as $$
  select coalesce(string_agg(coalesce(c.value ->> 'role', '-') || ' ' || coalesce(((c.value ->> 'trip_at')::timestamptz
    = (select departure_at from public.trips where id = 'a2800000-0000-4000-8000-000000000001'))::text, '-'), ','), '')
  from jsonb_array_elements(svc.outbox_claim(100)) as c
$$;
create function pg_temp.statuses() returns text language sql as $$
  select coalesce(string_agg(status::text || ' ' || coalesce(last_error, '-'), ','), '') from private.notification_outbox
$$;

select pg_temp.remind(interval '15 minutes', 15, 'U-ACC');
select is(pg_temp.claimed(), 'reminder.t15', 'a passenger reminder at its time is claimed');
select pg_temp.remind(interval '10 minutes', 15, 'U-ACC');
select is(pg_temp.claimed(), 'reminder.t15', 'still claimed 5 minutes late');
select pg_temp.remind(interval '15 minutes', 15, 'U-DRV');
select is(pg_temp.claimed(), 'reminder.t15', 'a driver reminder at its time is claimed');

select pg_temp.remind(interval '15 minutes', 15, 'U-ACC');
select is(pg_temp.claimed_trip(), 'passenger true', 'a claimed passenger reminder keeps trip_at and role');
select pg_temp.remind(interval '15 minutes', 15, 'U-DRV');
select is(pg_temp.claimed_trip(), 'driver true', 'a claimed driver reminder keeps trip_at and role');

-- 30 minutes of retries later: the reminder was due 30 minutes ago.
select pg_temp.remind(interval '15 minutes', 15, 'U-ACC');
update private.notification_outbox set status = 'failed', attempts = 4,
  dedupe_key = regexp_replace(dedupe_key, '[0-9]+$', (floor(extract(epoch from now())) - 1800)::bigint::text);
select is(pg_temp.claimed(), '', 'a reminder more than 10 minutes late is not sent');
select is(pg_temp.statuses(), 'cancelled too_late', 'and its row says why');

select pg_temp.remind(interval '15 minutes', 15, 'U-DRV');
update public.trips set departure_at = departure_at + interval '20 minutes',
  latest_arrival_at = latest_arrival_at + interval '20 minutes' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.claimed(), '', 'no reminder for a departure that moved since');
select is(pg_temp.statuses(), 'cancelled no_longer_applies', 'and its row says why');

-- A departure moved while this rider's pick-up time did not: their reminder is still right (and its key is taken,
-- so the job would not write it again).
select pg_temp.remind(interval '15 minutes', 15, 'U-ACC');
update public.trips set departure_at = departure_at - interval '5 minutes' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.claimed(), 'reminder.t15', 'a passenger''s reminder follows the pick-up time, not the departure');

-- A pick-up moved by another accepted rider, the departure unchanged: the old reminder is not sent.
select pg_temp.remind(interval '15 minutes', 15, 'U-ACC');
update public.trip_stops set promised_at = promised_at + interval '5 minutes'
where booking_id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.claimed(), '', 'no reminder for a pick-up that moved since');
select is(pg_temp.statuses(), 'cancelled no_longer_applies', 'and its row says why');

-- A driver who has started is not told to leave; the passenger still waits for the car.
select pg_temp.remind(interval '15 minutes', 15, null);
update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001';
update public.trips set status = 'in_progress', driver_started_at = now()
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.claimed(), 'reminder.t15', 'the passenger''s reminder is still sent on a started trip');
select is((select count(*) from private.notification_outbox as o
  where o.recipient_id = pg_temp.uid('U-DRV') and o.status = 'cancelled'), 1::bigint,
  'the driver''s is not');
set local session_replication_role = replica; -- back to a trip not started, for the next case
update public.trips set status = 'scheduled', driver_started_at = null where id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;

-- The passenger's and the driver's reminders, then the only seat is cancelled.
select pg_temp.remind(interval '15 minutes', 15, null);
select is((select count(*) from private.notification_outbox), 2::bigint, 'two reminders wait');
select private.end_booking('a3300000-0000-4000-8000-000000000001', 'cancelled_by_passenger', 'member_choice',
  null, false, now());
delete from private.notification_outbox where event_type <> 'reminder.t15';
select is(pg_temp.claimed() not like '%reminder%', true, 'no reminder for a seat cancelled since');
select is((select count(*) from private.notification_outbox
  where status = 'cancelled' and last_error = 'no_longer_applies'), 2::bigint, 'neither for its driver');

-- Another event, however old, is retried as before.
delete from private.notification_outbox;
select private.emit('request.accepted', pg_temp.uid('U-ACC'), '{}', 'late-other');
update private.notification_outbox set status = 'failed', created_at = now() - interval '1 hour';
select is(pg_temp.claimed(), 'request.accepted', 'another push is still retried');

select * from finish();
rollback;
