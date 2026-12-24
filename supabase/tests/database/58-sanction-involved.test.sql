-- B40 part 3, L1 (the involved-party guard; design 06 §5.3, R-11): a moderator who filed a report about a member in the last
-- `moderation.involved_report_days` days, or who shares a trip with them that departs no earlier than
-- `moderation.involved_ride_days` days ago (a ride still to come counts), may not preview, warn, suspend or lift on that
-- member: `involved_party`. Another staff member acts instead. Fictitious people only; everything rolls back.
-- In (b) the seat B1 on T1 (U-DRV's trip) is moved to the moderator MOD, who then shares T1 with the target U-DRV.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(20);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- Runs one statement as a persona (aal2 for staff), keeping its effects: its jsonb result, or {state, message} when
-- it raises.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.preview(p_code text, p_user text, p_action text) returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_preview_sanction(%L::uuid, %L)',
    pg_temp.uid(p_user), p_action)) $$;
create function pg_temp.apply(p_code text, p_user text, p_action text, p_reason text default 'Repeated rude messages.',
  p_message text default null, p_reports text default '{}', p_key text default null) returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_apply_sanction(%L::uuid, %L, %L, %L, %L::uuid[], %L::uuid, %L)',
    pg_temp.uid(p_user), p_action, p_reason, p_message, p_reports, p_key,
    case when p_action <> 'warn' then 'other' end)) $$;
create function pg_temp.lift(p_code text, p_action text, p_reason text default 'The appeal was upheld.')
returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_lift_sanction(%L::uuid, %L)', p_action, p_reason)) $$;
create function pg_temp.reset(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
-- A report from p_reporter naming p_target, p_days old, in any status.
create function pg_temp.old_report(p_n int, p_reporter text, p_target text, p_days int) returns void language sql as $$
  insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence, status, created_at)
  values (format('a3900000-0000-4000-8000-0000000007%s', lpad(p_n::text, 2, '0'))::uuid, pg_temp.uid(p_reporter), 'member',
    pg_temp.uid(p_target), 'harassment', 'chat', jsonb_build_object('schema', 1), 'open', now() - make_interval(days => p_days)) $$;
create function pg_temp.msg(p_json jsonb) returns text language sql as $$ select p_json ->> 'message' $$;

select is((select (value #>> '{}')::int from public.app_settings where key = 'moderation.involved_report_days'), 90, 'the report window defaults to 90 days');
select is((select (value #>> '{}')::int from public.app_settings where key = 'moderation.involved_ride_days'), 30, 'the ride window defaults to 30 days');

-- ================================================================================================================
-- (a) a report the moderator filed
-- ================================================================================================================
select pg_temp.old_report(1, 'MOD', 'U-UNR', 89);
select is(pg_temp.msg(pg_temp.preview('MOD', 'U-UNR', 'warn')), 'involved_party', 'a report filed 89 days ago: the preview is refused');
select is(pg_temp.msg(pg_temp.apply('MOD', 'U-UNR', 'warn')), 'involved_party', 'and so is the sanction');
select is((select count(*) from public.moderation_actions as m where m.target_user_id = pg_temp.uid('U-UNR')), 0::bigint,
  'and nothing was written');
select is(pg_temp.apply('ADM', 'U-UNR', 'suspend_7d') ->> 'status', 'suspended', 'another staff member (an admin) acts instead');
select is(pg_temp.msg(pg_temp.lift('MOD', (select m.id::text from public.moderation_actions as m
    where m.target_user_id = pg_temp.uid('U-UNR') and m.action = 'suspend'))), 'involved_party', 'a lift is refused the same way');
select pg_temp.reset(format($q$ update public.reports set created_at = now() - interval '91 days' where reporter_id = %L $q$,
  pg_temp.uid('MOD')));
select is(pg_temp.lift('MOD', (select m.id::text from public.moderation_actions as m
    where m.target_user_id = pg_temp.uid('U-UNR') and m.action = 'suspend')) ->> 'status', 'active',
  'the same report 91 days old is outside the window: the lift goes through');

-- ================================================================================================================
-- (b) a trip shared with the member
-- ================================================================================================================
select pg_temp.reset($q$ update public.bookings set passenger_id = (select p.user_id from tests.personas as p where p.code = 'MOD')
  where id = 'a3300000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.msg(pg_temp.preview('MOD', 'U-DRV', 'warn')), 'involved_party', 'a ride still to come with the target counts');
select pg_temp.reset($q$ update public.trips set departure_at = now() - interval '29 days', latest_arrival_at = now() - interval '29 days' + interval '20 minutes' where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.msg(pg_temp.apply('MOD', 'U-DRV', 'warn')), 'involved_party', 'a ride 29 days ago counts');
select pg_temp.reset($q$ update public.trips set departure_at = now() - interval '31 days', latest_arrival_at = now() - interval '31 days' + interval '20 minutes' where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.msg(pg_temp.preview('MOD', 'U-DRV', 'warn')), null, 'a ride 31 days ago is outside the window');
update public.app_settings set value = '60'::jsonb where key = 'moderation.involved_ride_days';
select is(pg_temp.msg(pg_temp.preview('MOD', 'U-DRV', 'warn')), 'involved_party', 'the window is the setting: at 60 days it counts again');
select pg_temp.reset($q$ update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = 'a3300000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.msg(pg_temp.preview('MOD', 'U-DRV', 'warn')), null, 'a seat that was cancelled is no shared trip');

-- ================================================================================================================
-- (c) the other ways to share a trip, and what does not count
-- ================================================================================================================
-- T1 is tomorrow again, U-DRV drives it, B1 is U-ACC's confirmed seat and B2 MOD's confirmed seat.
select pg_temp.reset($q$ update public.trips set departure_at = now() + interval '1 day', latest_arrival_at = now() + interval '1 day 20 minutes',
  window_end_at = now() + interval '1 day 50 minutes'
  where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select pg_temp.reset($q$ update public.bookings set passenger_id = (select p.user_id from tests.personas as p where p.code = 'U-ACC'),
  status = 'confirmed', cancelled_at = null where id = 'a3300000-0000-4000-8000-000000000001' $q$);
select pg_temp.reset($q$ update public.bookings set passenger_id = (select p.user_id from tests.personas as p where p.code = 'MOD'),
  status = 'confirmed', cancelled_at = null where id = 'a3300000-0000-4000-8000-000000000002' $q$);
select is(pg_temp.msg(pg_temp.preview('MOD', 'U-ACC', 'warn')), 'involved_party', 'two passengers of one trip are parties to each other');
select pg_temp.reset($q$ update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = 'a3300000-0000-4000-8000-000000000002' $q$);
select is(pg_temp.msg(pg_temp.preview('MOD', 'U-ACC', 'warn')), null, 'the moderator''s own cancelled seat is no shared trip');
select pg_temp.reset($q$ update public.bookings set status = 'confirmed', cancelled_at = null where id = 'a3300000-0000-4000-8000-000000000002' $q$);
select pg_temp.reset($q$ update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = 'a3300000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.msg(pg_temp.preview('MOD', 'U-ACC', 'warn')), null, 'nor is the target''s own cancelled seat');
select pg_temp.reset($q$ update public.bookings set status = 'confirmed', cancelled_at = null where id = 'a3300000-0000-4000-8000-000000000001' $q$);
select pg_temp.reset($q$ update public.trips set status = 'cancelled', cancelled_at = now(), cancelled_by = 'system', cancel_reason_code = 'moderation',
  late_cancel = false where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.msg(pg_temp.preview('MOD', 'U-ACC', 'warn')), null, 'a cancelled trip is no shared trip');
select pg_temp.reset($q$ update public.trips set status = 'scheduled', cancelled_at = null, cancelled_by = null, cancel_reason_code = null,
  late_cancel = null where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select pg_temp.reset($q$ update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = 'a3300000-0000-4000-8000-000000000002' $q$);
select pg_temp.reset(format($q$ update public.trips set driver_id = %L where id = 'a2800000-0000-4000-8000-000000000001' $q$, pg_temp.uid('MOD')));
select is(pg_temp.msg(pg_temp.preview('MOD', 'U-ACC', 'warn')), 'involved_party', 'the driver is a party to a passenger of the trip');
select pg_temp.old_report(2, 'MOD', 'U-NEW', 10);
select is(pg_temp.msg(pg_temp.preview('MOD', 'U-DRV', 'warn')), null, 'a report about another member makes the moderator no party to this one');
-- The order (06 §5.3): the party check comes before the staff-target rule, so a moderator who is a party to another staff
-- member hears involved_party, not forbidden.
insert into public.user_roles (user_id, role, granted_by, reason)
values (pg_temp.uid('U-ACC'), 'moderator', pg_temp.uid('ADM'), 'a second moderator, the target of a report by MOD');
select pg_temp.old_report(3, 'MOD', 'U-ACC', 10);
select is(pg_temp.msg(pg_temp.preview('MOD', 'U-ACC', 'warn')), 'involved_party', 'a party to a moderator hears involved_party before forbidden');

select * from finish();
rollback;
