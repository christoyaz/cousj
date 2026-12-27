-- B43 part 5b, the completion of an account deletion (design 03 §3.18 as decided 23 Dec 2026; 02 §6 "Account deletion"; 08 §20.11):
-- svc.delete_account(p_user_id, p_now) deletes a member whose deletion was requested (request_account_deletion), once nothing keeps
-- it (no trip running; before the tenth day also no open dispute), and private.deletion_ready says when that is. It ends what is
-- left ahead, purges what has no foreign key (idempotency keys, rate-limit counters, route quotes, queued pushes), writes a
-- withdraw row for each consent still granted, deletes the profile (every
-- cascade and every set null of 02 runs) and writes one audit row with counts only. A report's evidence snapshot is immutable
-- (06 §9.3) and keeps the name and id as filed until the report's retention ends. The scan at the end looks for the member's id and
-- name in every row of every table. The sign-in account (auth.users) goes in the same transaction, with its sign-in log entries.
-- T1 and T2 are U-DRV's trips, B1 U-ACC's seat on T1, DP1 the open contest of U-ACC against U-DRV, R1 U-INV's pin.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(57);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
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
create function pg_temp.request(p_code text) returns jsonb
language sql as $$ select pg_temp.result_as(p_code, 'select public.request_account_deletion()') $$;
-- '<SQLSTATE>:<message>:<reason or state>' of a failing call as the service, or 'ok'.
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
  return v_state || ':' || v_message || ':' || coalesce(((v_detail::jsonb) ->> 'reason'), '');
end;
$$;
create function pg_temp.flip(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
-- Where a text appears in a row, anywhere (the row as JSON text), as 'schema.table', with the allowed ones listed by the caller.
create function pg_temp.found(p_text text) returns text[] language plpgsql as $$
declare
  r record;
  v bigint;
  v_out text[] := '{}';
begin
  for r in select n.nspname, c.relname from pg_class as c join pg_namespace as n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and n.nspname in ('public', 'private', 'svc', 'wallet') order by 1, 2 loop
    execute format('select count(*) from %I.%I as t where to_jsonb(t)::text ilike %L', r.nspname, r.relname, '%' || p_text || '%') into v;
    if v > 0 then v_out := v_out || (r.nspname || '.' || r.relname); end if;
  end loop;
  return v_out;
end;
$$;

-- Facts of the fixture the checks rely on, read before anything changes.
create temp table facts as
select pg_temp.uid('U-DRV') as drv, pg_temp.uid('U-INV') as inv, pg_temp.uid('U-ACC') as acc;
grant select on facts to public;
-- The report about U-DRV is closed (a report still open holds the member back, tested in 84).
select pg_temp.flip($q$ update public.reports set status = 'actioned', closed_at = now() where id = 'a3900000-0000-4000-8000-000000000001' $q$);

-- B57: U-DRV drove with a car of theirs, so their deletion also proves that a car on a ride does not hold it back.
insert into public.vehicles (id, owner_id, vehicle_model_id, model_year, colour, plate, seats_max)
select 'c5700000-0000-4000-8000-000000000083', (select drv from facts), m.id, m.model_year_to, 'grey', 'X8383', 4
from public.vehicle_models as m where m.slug = 'fixture-hatch';
update public.profiles set avatar_path = id::text || '/0a000000-0000-4000-8000-000000000083.jpg'
where id = (select v.owner_id from public.vehicles as v where v.id = 'c5700000-0000-4000-8000-000000000083');
select pg_temp.flip($q$ update public.trips set vehicle_id = 'c5700000-0000-4000-8000-000000000083'
  where driver_id = (select drv from facts) $q$);

-- ================================================================================================================
-- 1. Who may call it, and what it refuses
-- ================================================================================================================
select is((select has_function_privilege('anon', 'svc.delete_account(uuid, timestamptz)', 'execute')), false, 'the anonymous role cannot run it');
select is((select has_function_privilege('authenticated', 'svc.delete_account(uuid, timestamptz)', 'execute')), false, 'nor a signed-in member');
select is((select has_function_privilege('service_role', 'svc.delete_account(uuid, timestamptz)', 'execute')), true, 'only the service');
select is((select has_function_privilege('authenticated', 'private.deletion_ready(uuid, timestamptz)', 'execute')), false, 'the readiness check is internal');
select is(pg_temp.refusal(format('select svc.delete_account(%L, now())', gen_random_uuid())), 'PT404:not_found:', 'an unknown member is not found');
select is(pg_temp.refusal(format('select svc.delete_account(%L, now())', (select inv from facts))), 'PT409:invalid_state:deletion_not_requested',
  'a member who did not ask is refused');
select is(pg_temp.refusal('select svc.delete_account(null, now())'), 'PT400:invalid_input:', 'a null member is refused');
select is(pg_temp.refusal(format('select svc.delete_account(%L, null)', (select inv from facts))), 'PT400:invalid_input:', 'and a null time');

-- ================================================================================================================
-- 2. Ready, or not
-- ================================================================================================================
insert into auth.sessions (id, user_id) select p.session_id, p.user_id from tests.personas as p where p.code in ('U-INV', 'U-DRV')
on conflict (id) do nothing; -- the fixtures already insert them for the staff guard (B19)
select pg_temp.flip($q$ update public.trips set status = 'in_progress', started_at = now() where id = 'a2800000-0000-4000-8000-000000000002' $q$);
-- B26 (S0-124b): a home point goes the moment the deletion is asked.
insert into private.home_points (user_id, location)
values ((select inv from facts), extensions.st_setsrid(extensions.st_makepoint(35.62, 33.98), 4326)::extensions.geography);
-- B91: so does a saved ride, which holds a place too.
insert into public.saved_searches (member_id, campus_id, direction, pin, point_label, weekdays, window_start,
  window_end)
select (select inv from facts), t.campus_id, t.direction, t.home_pin, 'Antelias', 127, '07:00', '08:00'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select pg_temp.request('U-INV');
select is((select count(*) from public.saved_searches as s where s.member_id = (select inv from facts)), 0::bigint,
  'the saved rides are gone as soon as the deletion is asked');
select is((select count(*) from private.home_points as h where h.user_id = (select inv from facts)), 0::bigint,
  'the home point is gone as soon as the deletion is asked');
select pg_temp.request('U-DRV');
select is(private.deletion_ready((select inv from facts), now()), true, 'a member with only a pin is ready at once');
select is(private.deletion_ready((select acc from facts), now()), false, 'a member who did not ask is not ready');
select is(private.deletion_ready((select drv from facts), now() + interval '11 days'), false, 'a trip in progress keeps the member, even after the tenth day');
select is(pg_temp.refusal(format('select svc.delete_account(%L, now() + interval ''11 days'')', (select drv from facts))),
  'PT409:invalid_state:trip_in_progress', 'and the service refuses it');
select pg_temp.flip($q$ update public.trips set status = 'completed', started_at = now(), arrived_at = now(), completed_at = now() where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select is(private.deletion_ready((select drv from facts), now()), false, 'one with an open dispute is not ready before the tenth day');
select is(pg_temp.refusal(format('select svc.delete_account(%L, now() + interval ''8 days'')', (select drv from facts))), 'PT409:invalid_state:blockers',
  'the service refuses it, for the dispute');
select is(private.deletion_ready((select drv from facts),
    (select pp.deletion_requested_at from public.profile_private as pp where pp.user_id = (select drv from facts)) + interval '10 days'),
  true, 'and it is ready on the tenth day');

-- ================================================================================================================
-- 3. A member with a pin: gone, and nothing of them left
-- ================================================================================================================
insert into auth.flow_state (id, user_id, provider_type, authentication_method)
values (gen_random_uuid(), (select inv from facts), 'keycloak', 'oauth');
insert into public.push_tokens (user_id, token, platform, app_version)
values ((select inv from facts), 'ExponentPushToken[b43del]', 'android', '1.0.0');
insert into private.rate_limit_counters (action, subject, window_start, hits)
values ('b43.del@60', (select inv::text from facts), date_trunc('minute', now()), 1);
insert into private.rate_limit_counters (action, subject, window_start, hits)
values ('b35.message@60', 'a3500000-0000-4000-8000-0000000000c1:' || (select inv::text from facts), date_trunc('minute', now()), 1);
insert into private.idempotency_keys (user_id, key, rpc, args_hash, response)
values ((select inv from facts), 'f1000000-0000-4000-8000-0000000000b1', 'fixture_rpc', repeat('0', 64), '{"ok": true}');
-- The sign-in service's own log (auth.audit_log_entries) has no foreign key and holds the e-mail address and the network address:
-- one entry by the member's id, one by their e-mail only (a failed sign-in), one about them by another actor, and one of nobody here.
insert into auth.audit_log_entries (id, payload, ip_address)
select 'f0000000-0000-4000-8000-0000000000a1', json_build_object('actor_id', inv::text, 'actor_username', 'x@net.demo.usj.test', 'action', 'login'), '203.0.113.7' from facts;
insert into auth.audit_log_entries (id, payload, ip_address)
select 'f0000000-0000-4000-8000-0000000000a2', json_build_object('actor_username', (select u.email from auth.users as u where u.id = inv), 'action', 'user_repeated_signup'), '203.0.113.8' from facts;
insert into auth.audit_log_entries (id, payload, ip_address)
select 'f0000000-0000-4000-8000-0000000000a3', json_build_object('actor_id', gen_random_uuid()::text, 'action', 'user_deleted', 'traits', json_build_object('user_id', inv::text)), '203.0.113.9' from facts;
insert into auth.audit_log_entries (id, payload, ip_address)
values ('f0000000-0000-4000-8000-0000000000a4', '{"actor_id": "b4300000-0000-4000-8000-0000000000aa", "actor_username": "nobody@net.demo.usj.test", "action": "login"}', '203.0.113.10');
create temp table done_inv as select svc.delete_account((select inv from facts), now() + interval '7 days') as answer;
grant select on done_inv to public;
select is((select count(*) from public.profiles as p where p.id = (select inv from facts)), 0::bigint, 'the profile is gone');
select is((select count(*) from public.profile_private as p where p.user_id = (select inv from facts)), 0::bigint, 'and its private part');
select is((select count(*) from auth.users as u where u.id = (select inv from facts)), 0::bigint, 'and the sign-in account, in the same transaction');
select is((select count(*) from auth.flow_state as f where f.user_id = (select inv from facts)), 0::bigint, 'and a sign-in flow left half done (it has no foreign key)');
select is((select count(*) from public.passenger_requests as r where r.passenger_id = (select inv from facts)), 0::bigint, 'and the pin');
select is((select count(*) from public.push_tokens as t where t.user_id = (select inv from facts)), 0::bigint, 'and the push tokens');
select is((select count(*) from private.rate_limit_counters as c where c.subject = (select inv::text from facts)), 0::bigint, 'and the counters');
select is((select count(*) from private.idempotency_keys as k where k.user_id = (select inv from facts)), 0::bigint, 'and the idempotency keys');
select is((select count(*) from private.rate_limit_counters as c where c.subject like '%:' || (select inv::text from facts)), 0::bigint,
  'and a per-conversation message counter, whose subject ends with their id');
select is((select count(*) from auth.audit_log_entries as e where e.id = 'f0000000-0000-4000-8000-0000000000a1'), 0::bigint,
  'and the sign-in log entries made under their id (e-mail address and network address)');
select is((select count(*) from auth.audit_log_entries as e where e.id = 'f0000000-0000-4000-8000-0000000000a2'), 0::bigint, 'or by their e-mail address only');
select is((select count(*) from auth.audit_log_entries as e where e.id = 'f0000000-0000-4000-8000-0000000000a3'), 0::bigint, 'or about them, made by another actor');
select is((select count(*) from auth.audit_log_entries as e where e.id = 'f0000000-0000-4000-8000-0000000000a4'), 1::bigint, 'and no entry of anybody else');
select is((select answer ->> 'user_id' from done_inv), (select inv::text from facts), 'the answer names the member by id only');
select is((select a.diff from private.audit_log as a where a.action = 'account.deleted' and a.entity_id = (select inv::text from facts)),
  '{"trips_cancelled": 0, "seats_cancelled": 0, "requests_cancelled": 0}'::jsonb, 'one audit row, with counts only');
select is(pg_temp.refusal(format('select svc.delete_account(%L, now())', (select inv from facts))), 'PT404:not_found:', 'a second call finds nobody');

-- ================================================================================================================
-- 4. A driver with an open dispute, on the tenth day
-- ================================================================================================================
-- A reminder the job wrote to a passenger
-- carries the driver's full name in its text, and goes with them.
insert into public.notifications (user_id, type, ctx, dedupe_key)
select (select acc from facts), 'reminder.t60', jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001', 'role', 'passenger',
  'booking_id', 'a3300000-0000-4000-8000-000000000001', 'driver_name', 'Karim Haddad'), 'b43-del-reminder';
insert into public.notifications (user_id, type, ctx, dedupe_key)
select (select acc from facts), 'reminder.t60', jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-0000000000ff', 'role', 'passenger',
  'booking_id', 'a3300000-0000-4000-8000-000000000001', 'driver_name', 'Zed Qwerty'), 'b43-del-reminder-other';
-- Their trip belongs to their weekly series (S1): the series goes with them, the trip stays with no series.
select pg_temp.flip($q$ update public.trips set series_id = 'a2900000-0000-4000-8000-000000000001' where id = 'a2800000-0000-4000-8000-000000000001' $q$);
-- A trip back ahead of them (as if one slipped past the request): completing ends it too, since a trip with no driver must be over.
select pg_temp.flip($q$ update public.trips set status = 'scheduled', cancelled_at = null, cancelled_by = null, cancel_reason_code = null,
  late_cancel = false where id = 'a2800000-0000-4000-8000-000000000001' $q$);
create temp table done_drv as select svc.delete_account((select drv from facts),
  (select pp.deletion_requested_at from public.profile_private as pp where pp.user_id = (select drv from facts)) + interval '10 days') as answer;
grant select on done_drv to public;
select is((select count(*) from public.profiles as p where p.id = (select drv from facts)), 0::bigint, 'the driver is gone on the tenth day');
select is((select count(*) from auth.users as u where u.id = (select drv from facts)), 0::bigint, 'with their sign-in account');
select is((select t.driver_id from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), null::uuid,
  'their trip stays, with no driver (pseudonymised)');
-- B75 (08 §20.4): a rating stays with its stars, with no link to the member, whether they received it (RA1) or gave it (RA2).
select is((select g.stars || ':' || coalesce(g.ratee_id::text, '-') from public.ratings as g where g.id = 'a3b00000-0000-4000-8000-000000000001'),
  '5:-', 'a rating about them is kept, with no ratee');
select is((select g.stars || ':' || coalesce(g.rater_id::text, '-') from public.ratings as g where g.id = 'a3b00000-0000-4000-8000-000000000002'),
  '5:-', 'a rating they gave is kept, with no rater');
select is((select t.status::text from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), 'cancelled', 'cancelled by the request');
select is((select d.against_user_id from public.disputes as d where d.id = 'a3800000-0000-4000-8000-0000000000d1'), null::uuid,
  'the open dispute is kept without their id');
select is((select d.status::text from public.disputes as d where d.id = 'a3800000-0000-4000-8000-0000000000d1'), 'open', 'and still open for staff');
select is((select count(*) from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000001' and r.target_user_id is null), 1::bigint,
  'the report about them is kept, with no target id');
select is((select count(*) from public.consents as c where c.user_id = (select drv from facts) and c.action = 'withdraw'),
  (select count(distinct c.purpose) from public.consents as c where c.user_id = (select drv from facts) and c.action = 'grant'),
  'each purpose they had granted has a withdraw row');
select is((select count(*) from public.consents as c where c.user_id = (select drv from facts) and c.action = 'withdraw' and c.source = 'system'
    and c.text_version = (select g.text_version from public.consents as g where g.user_id = c.user_id and g.purpose = c.purpose and g.action = 'grant'
      order by g.created_at desc, g.id desc limit 1)),
  (select count(*) from public.consents as c where c.user_id = (select drv from facts) and c.action = 'withdraw'),
  'each withdraw row comes from the system and names the text version that was granted');
select is((select count(*) from public.profiles as p where p.id = (select acc from facts)), 1::bigint, 'nobody else is touched');
select is((select count(*) from public.trip_series as s where s.id = 'a2900000-0000-4000-8000-000000000001'), 0::bigint, 'their weekly series is gone');
select is((select count(*) from public.trip_series_exceptions as e where e.series_id = 'a2900000-0000-4000-8000-000000000001'), 0::bigint, 'with its skipped dates');
select is((select count(*) from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001' and t.series_id is null), 1::bigint,
  'and the trip it made stays, with no series');
select is((select answer - 'user_id' from done_drv), '{"trips_cancelled": 1, "seats_cancelled": 0, "requests_cancelled": 0}'::jsonb,
  'the driver''s answer counts the trip the request left ahead');
select is(pg_temp.found((select drv::text from facts)),
  -- private.storage_deletions holds the photo's object name, which starts with the id, until the object is deleted.
  array['private.audit_log', 'private.storage_deletions', 'public.arrival_events', 'public.consents', 'public.reports',
    'public.trip_changes']::text[],
  'their id is left only where 02 §6 keeps it: the audit trail, the consent proof, the arrival and change trails, a report''s frozen evidence');
select is((select count(*) from public.notifications as n where n.ctx ->> 'driver_name' = 'Zed Qwerty'), 1::bigint,
  'another driver''s name stays in the reminder of their own trip');
select is(pg_temp.found('Karim'), array['public.reports']::text[], 'their name is left only in a report''s frozen evidence snapshot (06 §9.3)');
select is(pg_temp.found('Haddad'), array['public.reports']::text[], 'nor is their family name anywhere else');
select is(pg_temp.found('karim.haddad'), '{}'::text[], 'or their e-mail address');
select is(pg_temp.found('Nassar') || pg_temp.found('rana.nassar') || pg_temp.found((select inv::text from facts)),
  array['private.audit_log', 'public.consents']::text[], 'and the pin''s owner leaves only the audit trail''s and the consent proof''s id: no name, no e-mail');

-- B57: nothing of the car is left, plate included.
select is(pg_temp.found('X8383'), '{}'::text[], 'the driver''s plate is nowhere');
-- B58, X1-10: the photo's object is queued, and the sweep deletes it.
select is((select count(*) from private.storage_deletions as d where d.path like '%/0a000000-0000-4000-8000-000000000083.jpg'),
  1::bigint, 'the photo is queued for deletion');

select * from finish();
rollback;
