-- B43: design 03 T-VER-7 (§3.19). The earned "Verified" mark outlives the history it was earned on: after
-- private.job_pseudonymise_history takes the members' ids off the trip, profiles.verified_at is as it was; a completed
-- account deletion removes it with the profile, and a new account for the same identity (provisioned by the two sign-in
-- hooks) starts unverified. private.job_retention_reliability and private.job_retention_moderation, deleting old marks,
-- reports and sanctions of verified members, leave the mark as it was. On the fixtures' T1. Fictitious people only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(13);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.t1() returns uuid
language sql immutable as $$ select 'a2800000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.marks() returns text
language sql volatile as $$
  select string_agg(coalesce(p.verified_at::text, 'none'), ' ' order by p.id) from public.profiles as p
  where p.id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'))
$$;

-- T1 finished a year ago: both members earned the mark, no seat or request left open, no case naming the trip.
alter table public.profiles disable trigger user;
alter table public.trips disable trigger trips_status;
alter table public.bookings disable trigger bookings_status;
alter table public.reports disable trigger user;
alter table public.disputes disable trigger user;
alter table public.ride_requests disable trigger user;
update public.profiles set verified_at = '2026-01-01T08:00:00Z'
where id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
update public.bookings set status = 'completed', completed_at = now()
where trip_id = pg_temp.t1() and status in ('confirmed', 'boarded');
update public.trips set status = 'completed', completed_at = now() where id = pg_temp.t1();
update public.ride_requests set status = 'expired' where trip_id = pg_temp.t1() and status = 'pending';
delete from public.reports
where trip_id = pg_temp.t1() or booking_id in (select id from public.bookings where trip_id = pg_temp.t1());
delete from public.disputes where trip_id = pg_temp.t1();
-- The fixtures are in place: every trigger is back on before the code under test runs, so one that touched the mark shows.
set constraints all immediate; -- the queued deferred checks run now, else the ALTERs are refused
alter table public.profiles enable trigger user;
alter table public.trips enable trigger trips_status;
alter table public.bookings enable trigger bookings_status;
alter table public.reports enable trigger user;
alter table public.disputes enable trigger user;
alter table public.ride_requests enable trigger user;
create temp table before_ as select pg_temp.marks() as marks;

select ok(private.job_pseudonymise_history(now() + interval '12 months 1 day') >= 1, 'T-VER-7: the history job runs on T1');
select is((select count(t.driver_id) + count(b.passenger_id) from public.trips as t
    left join public.bookings as b on b.trip_id = t.id where t.id = pg_temp.t1()), 0::bigint,
  'T-VER-7: nothing on T1 names the driver or a passenger any more');
select is(pg_temp.marks(), (select marks from before_), 'T-VER-7: and both marks are as they were');

-- A confirmed late cancellation, a dismissed report and a warning about each verified member, then 13 months later the
-- two jobs that delete them: losing that history changes no mark.
insert into public.reliability_events (user_id, role, kind, trip_id, status)
values (pg_temp.uid('U-DRV'), 'driver', 'late_cancel', pg_temp.t1(), 'confirmed'),
  (pg_temp.uid('U-ACC'), 'passenger', 'late_cancel', pg_temp.t1(), 'confirmed');
insert into public.reports (reporter_id, target_kind, target_user_id, category, source, evidence, status, closed_at)
values (pg_temp.uid('U-ACC'), 'member', pg_temp.uid('U-DRV'), 'other', 'profile', '{"schema": 1}', 'dismissed', now()),
  (pg_temp.uid('U-DRV'), 'member', pg_temp.uid('U-ACC'), 'other', 'profile', '{"schema": 1}', 'dismissed', now());
insert into public.moderation_actions (target_user_id, moderator_id, action, reason)
values (pg_temp.uid('U-DRV'), pg_temp.uid('U-INV'), 'warn', 'B43 pgTAP warning'),
  (pg_temp.uid('U-ACC'), pg_temp.uid('U-INV'), 'warn', 'B43 pgTAP warning');
-- Counted in a second statement: one statement does not see what its own call deleted.
create temp table ran_ as select private.job_retention_reliability(now() + interval '13 months') as n;
select ok((select n from ran_) >= 2 and not exists (select 1 from public.reliability_events as e
    where e.user_id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'))),
  'T-VER-7: the reliability job deletes both members'' old marks');
select is(pg_temp.marks(), (select marks from before_), 'T-VER-7: which leaves both Verified marks as they were');
create temp table moderated_ as select private.job_retention_moderation(now() + interval '13 months') as n;
select ok((select n from moderated_) >= 4
    and not exists (select 1 from public.reports as r
      where r.target_user_id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC')))
    and not exists (select 1 from public.moderation_actions as a
      where a.target_user_id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'))),
  'T-VER-7: the moderation job deletes their old reports and warnings');
select is(pg_temp.marks(), (select marks from before_), 'T-VER-7: and both marks are still as they were');

-- The completion of a deletion takes the mark away with the profile.
create temp table gone_ as select pg_temp.uid('U-INV') as inv;
update public.profiles set verified_at = now() where id = (select inv from gone_);
select tests.authenticate_as('U-INV');
select public.request_account_deletion();
select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
select lives_ok(format('select svc.delete_account(%L, now() + interval ''11 days'')', (select inv from gone_)),
  'T-VER-7: a verified member''s deletion completes');
select is((select count(*) from public.profiles where id = (select inv from gone_)), 0::bigint,
  'T-VER-7: and no profile is left to carry the mark');

-- The same person signs in again: GoTrue asks the Before User Created hook, creates the account and its identity, and the
-- Custom Access Token hook provisions the profile (08 §5.5). Same tenant, object id and address; a new account id.
select set_config('app.auth_allowed_providers', 'keycloak', true),
  set_config('app.auth_allowed_tids', '11111111-1111-4111-8111-111111111111', true),
  set_config('app.auth_allowed_email_domains', 'demo.usj.test,net.demo.usj.test', true);
-- U-BAN's ban stands in the fixtures, so the hooks need the key to look the identity up (08 §5.5 B8), as production has.
select vault.create_secret('fictitious-test-key-b43-verified', 'ban_hash_key', 'B43 pgTAP only; rolled back');
create temp table again_ as
select '5b000000-0000-4000-8000-0000000000f7'::uuid as uid, '5e550000-0000-4000-8000-0000000000f7'::uuid as sid,
  p.email, jsonb_build_object('iss', 'http://idp.127.0.0.1.sslip.io:8080/realms/usj-dev', 'sub', p.user_id,
    'email', p.email, 'name', p.first_name || ' ' || p.last_name,
    'custom_claims', jsonb_build_object('oid', p.oid, 'tid', p.tid, 'acct', 0, 'roles', jsonb_build_array(p.badge),
      'xms_edov', true, 'given_name', p.first_name, 'family_name', p.last_name)) as data
from tests.personas as p where p.code = 'U-INV';
select is((select private.hook_before_user_created(jsonb_build_object('user', jsonb_build_object('email', a.email,
    'identities', '[]'::jsonb, 'app_metadata', jsonb_build_object('provider', 'keycloak'), 'user_metadata', a.data)))
  from again_ as a), '{}'::jsonb, 'T-VER-7: the same identity may sign up again');
insert into auth.users (id, email, raw_app_meta_data) select a.uid, a.email, '{"provider": "keycloak"}' from again_ as a;
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
select a.data ->> 'sub', a.uid, a.data, 'keycloak', now(), now() from again_ as a;
insert into auth.sessions (id, user_id, created_at, updated_at, aal) select a.sid, a.uid, now(), now(), 'aal1' from again_ as a;
select is((select private.hook_custom_access_token(jsonb_build_object('user_id', a.uid,
    'claims', jsonb_build_object('session_id', a.sid), 'authentication_method', 'oauth')) -> 'error' from again_ as a),
  null::jsonb, 'T-VER-7: its first token is issued');
select is((select count(*) from public.profiles as p join again_ as a on a.uid = p.id), 1::bigint,
  'T-VER-7: which provisions a new profile');
select is((select private.is_verified(a.uid) from again_ as a), false, 'T-VER-7: and the new account starts unverified');
select * from finish();
rollback;
