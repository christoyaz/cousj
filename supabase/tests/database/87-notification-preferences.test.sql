-- B93 (X7; review-log X7-4; 03 §3.20; 08 §23 X7): the per-type notification switches. get_notification_preferences
-- and set_notification_preferences are the member's own, behind features.notification_preferences (off as
-- shipped). private.emit still writes the inbox row, and skips only the push outbox row when the recipient's switch
-- for that event type is off. Who may call the two is the generated matrix
-- (supabase/tests/rpc/get_notification_preferences.test.sql, set_notification_preferences.test.sql); this file
-- proves the rules. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(39);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- What a persona's call returns, committed within the test's transaction, or the error's message.
create function pg_temp.run(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_message text;
  v_claims text := current_setting('request.jwt.claims', true);
  v_role text := current_setting('role');
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    perform set_config('role', v_role, true);
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    return v;
  exception when others then
    get stacked diagnostics v_message = message_text;
    return jsonb_build_object('error', v_message);
  end;
end;
$$;

-- One event to U-ACC, then whether it reached the push outbox (the inbox row is checked apart).
create function pg_temp.pushed(p_event text, p_ctx jsonb default '{}') returns boolean
language plpgsql as $$
declare
  v_key text := 'b93:' || p_event || ':' || gen_random_uuid()::text;
begin
  perform private.emit(p_event, pg_temp.uid('U-ACC'), p_ctx, v_key);
  if not exists (select 1 from public.notifications as n where n.dedupe_key = v_key) then
    raise exception 'no inbox row for %', p_event;
  end if;
  return exists (select 1 from private.notification_outbox as o where o.dedupe_key = v_key);
end;
$$;

insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-ACC'), 'ExponentPushToken[b93-acc]', 'android', '1.0.0')
on conflict (token) do nothing;

-- 1. As shipped: the flag is off, both calls refuse, and nothing is muted.
select is(private.feature('notification_preferences'), false, 'the flag ships off');
select is(pg_temp.run('U-ACC', $$select public.get_notification_preferences()$$) ->> 'error', 'invalid_input',
  'flag off: get refuses');
select is(pg_temp.run('U-ACC', $$select public.set_notification_preferences(false, null, null, null, null)$$) ->> 'error',
  'invalid_input', 'flag off: set refuses');
select is((select count(*)::int from public.notification_preferences where member_id = pg_temp.uid('U-ACC')), 0,
  'flag off: no row is written');

update public.app_settings set value = 'true' where key = 'features.notification_preferences';

-- 2. No row means everything on.
select is(pg_temp.run('U-ACC', $$select public.get_notification_preferences()$$),
  '{"requests": true, "trip_changes": true, "reminders": true, "messages": true, "saved_rides": true}'::jsonb,
  'a member with no row has every switch on');
select is((select count(*)::int from public.notification_preferences where member_id = pg_temp.uid('U-ACC')), 0,
  'reading writes no row');

-- 3. A switch is saved; null leaves the others as they are.
select is(pg_temp.run('U-ACC', $$select public.set_notification_preferences(false, null, null, null, null)$$),
  '{"requests": false, "trip_changes": true, "reminders": true, "messages": true, "saved_rides": true}'::jsonb,
  'set returns the saved switches');
select is(pg_temp.run('U-ACC', $$select public.set_notification_preferences(null, null, null, false, null)$$),
  '{"requests": false, "trip_changes": true, "reminders": true, "messages": false, "saved_rides": true}'::jsonb,
  'null keeps a switch as it was');
select is(pg_temp.run('U-DRV', $$select public.get_notification_preferences()$$) ->> 'requests', 'true',
  'another member keeps their own switches');

-- 4. A switch that is off keeps the inbox row and adds no push.
select is(pg_temp.pushed('request.created'), false, 'requests off: no push for request.created');
select is(pg_temp.pushed('invite.created'), false, 'requests off: no push for invite.created');
select is(pg_temp.pushed('message.new'), false, 'messages off: no push for message.new');
select is(pg_temp.pushed('trip.edited'), true, 'trip changes on: trip.edited still pushes');
select is(pg_temp.pushed('reminder.t60'), true, 'reminders on: reminder.t60 still pushes');
select is(pg_temp.pushed('saved_search.match'), true, 'saved rides on: saved_search.match still pushes');

-- 5. Everything off: the switched types stop, the safety and account notices never do.
select pg_temp.run('U-ACC', $$select public.set_notification_preferences(false, false, false, false, false)$$);
select is(
  (select array_agg(e order by e) from unnest(array[
    'request.accepted', 'request.declined', 'request.expired', 'request.cancelled', 'trip.edited',
    'trip.route_changed', 'trip.cancelled', 'trip.started', 'booking.cancelled_by_passenger',
    'booking.removed_by_driver', 'booking.cancelled_by_system', 'series_booking.ended', 'driver.at_pickup',
    'arrival.recorded', 'contest.resolved', 'reminder.t15', 'rating.requested', 'saved_search.match',
    'invite.accepted', 'invite.declined', 'invite.expired', 'booking.renewal_skipped', 'booking.renewed_price_up']) as e
   where pg_temp.pushed(e)),
  null::text[], 'every switched type is muted');
select is(pg_temp.pushed('late_arrival.marked', '{"side": "passenger"}'), false,
  'trip changes off: a passenger''s late notice is muted');
select is(pg_temp.pushed('late_arrival.marked', '{"side": "driver"}'), true,
  'the driver''s own late mark is never muted');
-- The whole catalogue (03 §3.20), read from its own source: with every switch off, exactly these still push (and a
-- driver's own late mark, above). An event added later lands here until it joins a switch or this list.
create function pg_temp.push_events() returns setof text
language sql stable as $$
  select m[1] from pg_catalog.pg_proc as p,
    regexp_matches(p.prosrc, '\(''([a-z_]+\.[a-z_0-9]+)'', ''push\.[a-z_0-9]+''', 'g') as m
  where p.pronamespace = 'private'::regnamespace and p.proname = 'push_catalogue'
$$;
select ok((select count(*) from pg_temp.push_events()) >= 55, 'the catalogue is read (not an empty pass)');
select set_eq(
  $$ select e from pg_temp.push_events() as e where pg_temp.pushed(e, '{"side": "passenger"}') $$,
  array['request.needs_funds', 'trip.holiday_prompt', 'booking.renewal_needs_funds', 'noshow.marked',
    'driver_no_show.reported', 'contest.opened', 'wallet.topup_completed', 'wallet.topup_failed', 'wallet.released',
    'wallet.release_blocked', 'wallet.withdrawal_completed', 'wallet.withdrawal_failed', 'wallet.disabled',
    'moderation.warned', 'moderation.suspended', 'moderation.banned', 'moderation.lifted', 'export.ready',
    'content.removed', 'trip.security_cancelled', 'vehicle.review_decided', 'staff.report_new',
    'staff.report_escalated', 'staff.contest_new', 'staff.admin_granted', 'staff.fuel_price_pending',
    'staff.release_blocked', 'staff.wallet_invariants_red', 'staff.core_invariants_red', 'staff.fuel_price_failed', 'staff.settlement_failed'],
  'safety, account, wallet and staff notices are never muted, and nothing else gets through');

-- One switch off at a time: the save touches that switch only, and exactly its own events stop (03 §3.20), so two
-- switches cannot be crossed in either function unseen.
create function pg_temp.only_off(p_switch text) returns jsonb
language sql as $$
  select pg_temp.run('U-ACC', format(
    'select public.set_notification_preferences(%L, %L, %L, %L, %L)',
    p_switch <> 'requests', p_switch <> 'trip_changes', p_switch <> 'reminders', p_switch <> 'messages',
    p_switch <> 'saved_rides'))
$$;
create function pg_temp.all_on_but(p_switch text) returns jsonb
language sql immutable as $$
  select '{"requests": true, "trip_changes": true, "reminders": true, "messages": true, "saved_rides": true}'::jsonb
    || jsonb_build_object(p_switch, false)
$$;
create function pg_temp.muted() returns setof text
language sql as $$
  select e from pg_temp.push_events() as e where not pg_temp.pushed(e, '{"side": "passenger"}')
$$;

select is(pg_temp.only_off('requests'), pg_temp.all_on_but('requests'), 'only requests is saved off');
select set_eq($$ select pg_temp.muted() $$,
  array['request.created', 'invite.created', 'invite.accepted', 'invite.declined', 'invite.expired'],
  'requests off mutes its own events only');

select is(pg_temp.only_off('trip_changes'), pg_temp.all_on_but('trip_changes'), 'only trip changes is saved off');
select set_eq($$ select pg_temp.muted() $$,
  array['request.accepted', 'request.declined', 'request.expired', 'request.cancelled', 'trip.edited',
    'trip.route_changed', 'trip.cancelled', 'trip.started', 'booking.cancelled_by_passenger',
    'booking.removed_by_driver', 'booking.cancelled_by_system', 'booking.renewal_skipped', 'booking.renewed_price_up',
    'series_booking.ended', 'driver.at_pickup', 'arrival.recorded', 'contest.resolved', 'late_arrival.marked'],
  'trip changes off mutes its own events only');

select is(pg_temp.only_off('reminders'), pg_temp.all_on_but('reminders'), 'only reminders is saved off');
select set_eq($$ select pg_temp.muted() $$, array['reminder.t60', 'reminder.t15', 'rating.requested'],
  'reminders off mutes its own events only');

select is(pg_temp.only_off('messages'), pg_temp.all_on_but('messages'), 'only messages is saved off');
select set_eq($$ select pg_temp.muted() $$, array['message.new'], 'messages off mutes its own events only');

select is(pg_temp.only_off('saved_rides'), pg_temp.all_on_but('saved_rides'), 'only saved rides is saved off');
select set_eq($$ select pg_temp.muted() $$, array['saved_search.match'], 'saved rides off mutes its own events only');

-- The same on a first save, which inserts the row: the upsert's two branches are written apart.
create function pg_temp.first_save(p_switch text) returns jsonb
language plpgsql as $$
begin
  delete from public.notification_preferences where member_id = pg_temp.uid('U-ACC');
  return pg_temp.only_off(p_switch);
end;
$$;
select is(
  (select jsonb_object_agg(s, pg_temp.first_save(s)) from unnest(array[
    'requests', 'trip_changes', 'reminders', 'messages', 'saved_rides']) as s),
  (select jsonb_object_agg(s, pg_temp.all_on_but(s)) from unnest(array[
    'requests', 'trip_changes', 'reminders', 'messages', 'saved_rides']) as s),
  'a first save stores each switch in its own place');

-- Null keeps every switch, not only the one tried above.
select pg_temp.run('U-ACC', $$select public.set_notification_preferences(false, false, false, false, false)$$);
select is(pg_temp.run('U-ACC', $$select public.set_notification_preferences(null, null, null, null, null)$$),
  '{"requests": false, "trip_changes": false, "reminders": false, "messages": false, "saved_rides": false}'::jsonb,
  'null keeps each of the five as it was');

-- Back to everything off, as the next sections expect.
select pg_temp.run('U-ACC', $$select public.set_notification_preferences(false, false, false, false, false)$$);

-- A deleting account reaches neither call (the matrix's account_deleting rows).
savepoint deleting;
update public.profile_private set account_status = 'deleting', deletion_requested_at = now()
where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.run('U-ACC', $$select public.get_notification_preferences()$$) ->> 'error', 'account_inactive',
  'a deleting account: get refuses');
select is(pg_temp.run('U-ACC', $$select public.set_notification_preferences(true, null, null, null, null)$$) ->> 'error',
  'account_inactive', 'a deleting account: set refuses');
rollback to savepoint deleting;

-- 6. The kill switch: with the flag off again, the stored switches mute nothing.
update public.app_settings set value = 'false' where key = 'features.notification_preferences';
select is(pg_temp.pushed('request.created'), true, 'flag off: a stored switch mutes nothing');

select is(private.export_data(pg_temp.uid('U-ACC')) -> 'notification_preferences' ->> 'messages', 'false',
  'the data export holds the member''s own switches');

-- 7. The table is reached only through the two calls, and leaves with the profile.
select is(has_table_privilege('authenticated', 'public.notification_preferences', 'select'), false,
  'authenticated cannot read the table');
select is(has_table_privilege('authenticated', 'public.notification_preferences', 'insert, update, delete'), false,
  'authenticated cannot write the table');
select is(
  (select c.confdeltype::text from pg_catalog.pg_constraint as c
   where c.conrelid = 'public.notification_preferences'::regclass and c.contype = 'f'
     and c.confrelid = 'public.profiles'::regclass),
  'c', 'a deleted profile takes its switches with it');

select * from finish();
rollback;
