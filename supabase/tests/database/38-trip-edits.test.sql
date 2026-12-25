-- B36 part 3a, the edits that need no quote (design 03 §1.3, §1.4, §3.8, §4.2 update_trip; 02 §6.3.5 trip_changes,
-- §6.4.5 edit_seq_seen and free_cancel_until; 05 M32): the driver changes the seats or the note of one occurrence
-- (the departure, the latest arrival and the pin come with part 3b, with their quote). Every accepted edit bumps
-- edit_seq, writes one trip_changes row and an audit row, frees the live seats' cancellation until the departure
-- (DL-3) and tells each live passenger and pending requester (trip.edited). A passenger reads the trip's last
-- change and keeps their seat (acknowledge_trip_change). Who may call each RPC is the generated matrix
-- (supabase/tests/rpc/<name>.test.sql); this file proves the rules. Fictitious people and public corners only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(55);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs p_setup as the owner, then p_sql as a persona, then (as the owner) the probe query, whose single jsonb value
-- is returned with the result: {"ok": result, "probe": …} or {state, message, detail}. Always rolled back.
create function pg_temp.call(p_code text, p_sql text, p_probe text default 'select null::jsonb',
  p_setup text default null) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    if p_setup is not null then
      execute p_setup;
    end if;
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    execute p_probe into v_probe;
    v := jsonb_build_object('ok', v, 'probe', v_probe);
    raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- update_trip on T1 (or p_trip) by p_code, with the patch; the outcome as "code rule-or-field".
create function pg_temp.upd(p_code text, p_patch text, p_seq integer default 1,
  p_trip text default 'a2800000-0000-4000-8000-000000000001', p_scope text default 'occurrence',
  p_setup text default null) returns text
language sql as $$
  select case when r ? 'ok' then 'ok'
    else concat_ws(' ', r ->> 'message', coalesce(r -> 'detail' ->> 'rule', r -> 'detail' ->> 'field')) end
  from pg_temp.call(p_code, format('select public.update_trip(%L, %s, %L, %L)', p_trip, p_seq, p_patch, p_scope),
    'select null::jsonb', p_setup) as r
$$;

-- 1. The patch.
select is(pg_temp.upd('U-DRV', '[]'), 'invalid_input object', 'a patch that is not an object');
select is(pg_temp.upd('U-DRV', '{}'), 'invalid_input object', 'an empty patch');
select is(pg_temp.upd('U-DRV', '{"campus_id": "a2800000-0000-4000-8000-000000000002"}'), 'invalid_input unknown_key',
  'a campus cannot change (T-CAMP-10)');
select is(pg_temp.upd('U-DRV', '{"direction": "from_campus"}'), 'invalid_input unknown_key',
  'nor a direction (T-CAMP-10)');
select is(pg_temp.upd('U-DRV', format('{"departure_at": "%s"}', (select to_jsonb(departure_at - interval '10 minutes') #>> '{}'
    from public.trips where id = 'a2800000-0000-4000-8000-000000000001'))), 'invalid_input required',
  'the departure needs its quote (39-trip-edit-quotes)');
select is(pg_temp.upd('U-DRV', '{"pin": {"lat": 33.98, "lng": 35.62, "label": "Kaslik"}}'), 'invalid_input required',
  'so does the pin');
select is(pg_temp.upd('U-DRV', '{"price_cap_minor": 100}'), 'invalid_input not_available',
  'an extra''s key while its feature is off (X3)');
select is(pg_temp.upd('U-DRV', '{"notes": "x"}', 1, 'a2800000-0000-4000-8000-000000000001', 'series_future'),
  'invalid_input not_available', 'series_future comes with B29');
select is(pg_temp.upd('U-DRV', '{"notes": "x"}', 1, 'a2800000-0000-4000-8000-000000000001', 'weekly'),
  'invalid_input allowed', 'weekly is not an edit scope');

-- 2. Who and which version.
select is(pg_temp.upd('U-DRV', '{"notes": "x"}', 1, 'a2800000-0000-4000-8000-0000000000ff'), 'not_found trip_id',
  'an unknown trip');
select is(pg_temp.upd('U-UNR', '{"notes": "x"}', 1, 'a2800000-0000-4000-8000-000000000001', 'occurrence', format(
    $s$insert into public.attestations (user_id, kind, text_version) values (%L, 'driver_licence_insurance',
      'driver_licence_insurance@v1')$s$, pg_temp.uid('U-UNR'))),
  'not_found trip_id', 'another driver''s trip is not_found');
select is(pg_temp.upd('U-ACC', '{"notes": "x"}'), 'driver_attestation_required',
  'a member who is not a driver (03 §4.2 assert_driver)');
select is(pg_temp.call('U-DRV', $s$select public.update_trip('a2800000-0000-4000-8000-000000000002', 1, '{"notes": "x"}')$s$)
    -> 'detail', '{"edit_seq": 2}'::jsonb,
  'an edit_seq that is not the one shown: version_conflict with the current one');
select is(pg_temp.upd('U-DRV', '{"notes": "x"}', 2), 'version_conflict', 'version_conflict''s code');

-- 3. The seats.
select is(pg_temp.upd('U-DRV', '{"seats_total": 5}'), 'invalid_input seats_1_to_4', 'more than 4 seats');
select is(pg_temp.upd('U-DRV', '{"seats_total": 0}'), 'invalid_input seats_1_to_4', 'no seat');
select is(pg_temp.upd('U-DRV', '{"seats_total": "3"}'), 'invalid_input seats_1_to_4', 'seats as text');
select is(pg_temp.upd('U-DRV', '{"seats_total": 2.5}'), 'invalid_input seats_1_to_4', 'half a seat');
select is(pg_temp.upd('U-DRV', '{"seats_total": 1}', 1, 'a2800000-0000-4000-8000-000000000001', 'occurrence',
    $s$update public.trips set seats_booked = 2 where id = 'a2800000-0000-4000-8000-000000000001'$s$),
  'invalid_input seats_below_booked', 'fewer seats than booked');
select is(pg_temp.upd('U-DRV', '{"seats_total": 2}', 1, 'a2800000-0000-4000-8000-000000000001', 'occurrence',
    $s$update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001'$s$),
  'invalid_state seats_total', 'while boarding the seats only go up');
select is(pg_temp.upd('U-DRV', '{"seats_total": 4}', 1, 'a2800000-0000-4000-8000-000000000001', 'occurrence',
    $s$update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001'$s$),
  'ok', 'and may go up');
select is(pg_temp.upd('U-DRV', '{"notes": "x"}', 1, 'a2800000-0000-4000-8000-000000000001', 'occurrence',
    $s$update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000001'$s$),
  'invalid_state notes', 'nothing changes once the trip is under way');

-- 4. The note.
select is(pg_temp.upd('U-DRV', format('{"notes": "%s"}', repeat('a', 301))), 'invalid_input max_length',
  'a note over 300 characters');
select is(pg_temp.upd('U-DRV', '{"notes": 3}'), 'invalid_input text', 'a note that is not text');
select is(pg_temp.upd('U-DRV', '{"notes": "Fixture note"}', 2, 'a2800000-0000-4000-8000-000000000002'),
  'invalid_input no_change', 'the same note again changes nothing');
select is(pg_temp.upd('U-DRV', '{"seats_total": 3}'), 'invalid_input no_change', 'nor the same seats');
select is((pg_temp.call('U-DRV',
    $s$select public.update_trip('a2800000-0000-4000-8000-000000000002', 2, '{"notes": "   "}')$s$,
    $p$select jsonb_build_object('notes', t.notes, 'fields', c.fields) from public.trips as t
       join public.trip_changes as c on c.trip_id = t.id and c.edit_seq = t.edit_seq
       where t.id = 'a2800000-0000-4000-8000-000000000002'$p$)) -> 'probe',
  '{"notes": null, "fields": {"notes": ["Fixture note", null]}}'::jsonb, 'a blank note clears it');

-- 5. An accepted edit on T1: B1 (U-ACC) live, RQ1 (U-REQ) pending, bx (U-CXL) cancelled.
create temp table edit1 as
select pg_temp.call('U-DRV', $s$select public.update_trip('a2800000-0000-4000-8000-000000000001', 1,
    '{"seats_total": 4, "notes": "Leaving from the Kaslik corner"}')$s$,
  $p$select jsonb_build_object(
    'trip', (select jsonb_build_object('seats_total', t.seats_total, 'notes', t.notes, 'edit_seq', t.edit_seq)
      from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
    'change', (select jsonb_build_object('edit_seq', c.edit_seq, 'actor', c.actor, 'fields', c.fields,
        'shifted_stops', c.shifted_stops, 'by_driver', c.changed_by = t.driver_id)
      from public.trip_changes as c join public.trips as t on t.id = c.trip_id
      where c.trip_id = 'a2800000-0000-4000-8000-000000000001'),
    'free', (select b.free_cancel_until = t.departure_at and b.edit_seq_seen = 1
      from public.bookings as b join public.trips as t on t.id = b.trip_id
      where b.id = 'a3300000-0000-4000-8000-000000000001'),
    'cancelled_seat', (select b.free_cancel_until from public.bookings as b
      where b.id = 'a3300000-0000-4000-8000-000000000002'),
    'told', (select jsonb_agg(p.code order by p.code) from public.notifications as n
      join tests.personas as p on p.user_id = n.user_id
      where n.type = 'trip.edited' and n.ctx ->> 'trip_id' = 'a2800000-0000-4000-8000-000000000001'),
    'ctx', (select n.ctx - 'trip_id' from public.notifications as n join tests.personas as p on p.user_id = n.user_id
      where n.type = 'trip.edited' and p.code = 'U-ACC'),
    'expiry_kept', (select r.expires_at = least(t.departure_at - interval '15 minutes', r.created_at + interval '12 hours')
      from public.ride_requests as r join public.trips as t on t.id = r.trip_id
      where r.id = 'a3100000-0000-4000-8000-000000000001'),
    'audit', (select jsonb_build_object('entity_id', a.entity_id, 'diff', a.diff) from private.audit_log as a
      where a.action = 'trip.edit'))$p$) as r;
select is((select r -> 'ok' from edit1),
  '{"trip_ids": ["a2800000-0000-4000-8000-000000000001"], "edit_seq": 2, "notified": 2}'::jsonb,
  'the edit returns the trip, its new edit_seq and how many members were told');
select is((select r -> 'probe' -> 'trip' from edit1),
  '{"seats_total": 4, "notes": "Leaving from the Kaslik corner", "edit_seq": 2}'::jsonb, 'the trip takes the patch');
select is((select r -> 'probe' -> 'change' from edit1),
  '{"edit_seq": 2, "actor": "member", "by_driver": true, "shifted_stops": [],
    "fields": {"seats_total": [3, 4], "notes": [null, "Leaving from the Kaslik corner"]}}'::jsonb,
  'one trip_changes row: old and new of each changed field (02 §6.3.5)');
select is((select r -> 'probe' -> 'free' from edit1), 'true'::jsonb,
  'the live seat cancels free until the departure (DL-3) and has not seen the edit');
select is((select r -> 'probe' -> 'cancelled_seat' from edit1), 'null'::jsonb, 'a cancelled seat is left alone');
select is((select r -> 'probe' -> 'told' from edit1), '["U-ACC", "U-REQ"]'::jsonb,
  'trip.edited to the live passenger and the pending requester, not the driver nor a cancelled seat');
select is((select r -> 'probe' -> 'ctx' from edit1),
  (select jsonb_build_object('edit_seq', 2, 'changed', 'notes,seats_total', 'campus_id', t.campus_id,
    'direction', t.direction, 'driver_name', 'Karim Haddad',
    'departure_at', to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
    from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'the notice names the fields, never their values (the trip''s own departure and driver apart)');
select is((select r -> 'probe' -> 'expiry_kept' from edit1), 'true'::jsonb,
  'the pending request keeps its DL-11 expiry');
select is((select r -> 'probe' -> 'audit' from edit1),
  '{"entity_id": "a2800000-0000-4000-8000-000000000001", "diff": {"edit_seq": 2, "changed": "notes,seats_total"}}'::jsonb,
  'an audit row with the changed fields, never the note''s text');

-- 6. The day's limit and idempotency.
select is(pg_temp.call('U-DRV', $s$with a as (select public.update_trip('a2800000-0000-4000-8000-000000000002', 2,
      '{"notes": "One"}') as v)
    select public.update_trip('a2800000-0000-4000-8000-000000000002', 3, '{"notes": "Two"}') from a$s$,
    'select null::jsonb', $s$update public.app_settings set value = '1' where key = 'limits.trip_edits_per_day'$s$)
    ->> 'message', 'rate_limited', 'over limits.trip_edits_per_day');
select is(pg_temp.call('U-DRV', $s$select public.update_trip('a2800000-0000-4000-8000-000000000002', 2,
      '{"notes": "One"}')$s$,
    $q$select to_jsonb((select string_agg(c.subject, ',') from private.rate_limit_counters as c
      where c.action = 'update_trip@86400'))$q$) -> 'probe', to_jsonb('a2800000-0000-4000-8000-000000000002'::text),
  'the day''s edits are counted per trip, not per driver (08 §14.2)');
select is(pg_temp.call('U-DRV', $s$with a as (select public.update_trip('a2800000-0000-4000-8000-000000000002', 2,
      '{"notes": "One"}', 'occurrence', null, false, 'f3600000-0000-4000-8000-000000000001') as v)
    select to_jsonb(public.update_trip('a2800000-0000-4000-8000-000000000002', 2, '{"notes": "One"}', 'occurrence',
      null, false, 'f3600000-0000-4000-8000-000000000001') = a.v) from a$s$) -> 'ok', 'true'::jsonb,
  'the same key replays the response');
select is(pg_temp.call('U-DRV', $s$with a as (select public.update_trip('a2800000-0000-4000-8000-000000000002', 2,
      '{"notes": "One"}', 'occurrence', null, false, 'f3600000-0000-4000-8000-000000000001') as v)
    select public.update_trip('a2800000-0000-4000-8000-000000000002', 2, '{"notes": "Two"}', 'occurrence', null, false,
      'f3600000-0000-4000-8000-000000000001') from a$s$) ->> 'message', 'idempotency_key_reused',
  'the same key with another patch');

-- 7. Reading the last change and keeping the seat (05 M32), after the edit of section 5 (T1 at edit_seq 2).
select is((pg_temp.call('U-ACC', $s$select public.get_last_trip_change('a3300000-0000-4000-8000-000000000001')$s$,
    'select null::jsonb', $s$update public.trips set edit_seq = 2, seats_total = 4 where id = 'a2800000-0000-4000-8000-000000000001';
      insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields)
      select t.id, 2, t.driver_id, 'member', '{"seats_total": [3, 4]}' from public.trips as t
      where t.id = 'a2800000-0000-4000-8000-000000000001'$s$) -> 'ok') - 'change_id' - 'created_at' - 'new_pickup_eta_at',
  '{"edit_seq": 2, "acknowledged": false, "fields": [{"name": "seats_total", "old": 3, "new": 4}]}'::jsonb,
  'the passenger reads what changed, old and new, and that they have not kept their seat yet (the pickup time: 39)');
select is(pg_temp.call('U-ACC', $s$select public.get_last_trip_change('a3300000-0000-4000-8000-000000000001')$s$) -> 'ok',
  'null'::jsonb, 'no change: null');
select is(pg_temp.call('U-ACC', $s$select public.acknowledge_trip_change('a3300000-0000-4000-8000-000000000001', 2)$s$,
    $p$select to_jsonb(b.edit_seq_seen) from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'$p$,
    $s$update public.trips set edit_seq = 2 where id = 'a2800000-0000-4000-8000-000000000001'$s$) -> 'probe',
  '2'::jsonb, 'keeping the seat records the edit seen');
select is(pg_temp.call('U-ACC', $s$select public.acknowledge_trip_change('a3300000-0000-4000-8000-000000000001', 3)$s$)
    -> 'detail' ->> 'rule', 'current', 'an edit_seq the trip has not reached');
select is(pg_temp.call('U-ACC', $s$select public.acknowledge_trip_change('a3300000-0000-4000-8000-000000000001', 1)$s$,
    $p$select to_jsonb(b.edit_seq_seen) from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'$p$,
    $s$update public.trips set edit_seq = 2 where id = 'a2800000-0000-4000-8000-000000000001';
      update public.bookings set edit_seq_seen = 2 where id = 'a3300000-0000-4000-8000-000000000001'$s$) -> 'probe',
  '2'::jsonb, 'an older edit_seq keeps the newer one');
select is(pg_temp.call('U-CXL', $s$select public.acknowledge_trip_change('a3300000-0000-4000-8000-000000000002', 1)$s$)
    ->> 'message', 'invalid_state', 'a cancelled seat has nothing to keep');
select is(pg_temp.call('U-ACC', $s$select public.acknowledge_trip_change('a3300000-0000-4000-8000-000000000001', 1)$s$,
    'select null::jsonb', format($s$insert into public.blocks (blocker_id, blocked_id) values (%L, %L)$s$,
      pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'))) ->> 'message', 'not_found',
  'across a block the seat is not_found, as bookings_select (DM-7)');

-- 8. What a passenger reads of a change: only one made while their seat is live (review round 1).
select is(pg_temp.call('U-ACC', $s$select public.get_last_trip_change('a3300000-0000-4000-8000-000000000001')$s$,
    'select null::jsonb', $s$update public.trips set edit_seq = 2 where id = 'a2800000-0000-4000-8000-000000000001';
      insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields, created_at)
      select t.id, 2, t.driver_id, 'member', '{"notes": ["Old note", null]}', now() - interval '2 days'
      from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'$s$) -> 'ok',
  'null'::jsonb, 'a change made before the seat was confirmed stays with the driver');
select is(pg_temp.call('U-DRV', $s$select public.get_last_trip_change('a3300000-0000-4000-8000-000000000001')$s$,
    'select null::jsonb', $s$update public.trips set edit_seq = 2 where id = 'a2800000-0000-4000-8000-000000000001';
      insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields, created_at)
      select t.id, 2, t.driver_id, 'member', '{"notes": ["Old note", null]}', now() - interval '2 days'
      from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'$s$) -> 'ok' -> 'edit_seq',
  '2'::jsonb, 'which the driver still reads');
select is(pg_temp.call('U-CXL', $s$select public.get_last_trip_change('a3300000-0000-4000-8000-000000000002')$s$,
    'select null::jsonb', $s$update public.trips set edit_seq = 2 where id = 'a2800000-0000-4000-8000-000000000001';
      insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields)
      select t.id, 2, t.driver_id, 'member', '{"notes": ["Old note", null]}' from public.trips as t
      where t.id = 'a2800000-0000-4000-8000-000000000001'$s$) -> 'ok',
  'null'::jsonb, 'a cancelled seat reads no later change');

select is(pg_temp.call('U-DRV', $s$select public.update_trip('a2800000-0000-4000-8000-000000000001', 1,
      '{"notes": "Leaving from the Kaslik corner"}')$s$,
    $p$select to_jsonb(c.created_at > b.confirmed_at) from public.trip_changes as c, public.bookings as b
       where c.trip_id = 'a2800000-0000-4000-8000-000000000001' and b.id = 'a3300000-0000-4000-8000-000000000001'$p$,
    $s$update public.bookings set confirmed_at = now() where id = 'a3300000-0000-4000-8000-000000000001'$s$) -> 'probe',
  'true'::jsonb, 'a change is later than a seat confirmed while the edit waited for the trip (round 2)');

-- 9. The table: append-only, no client write (02 §6.3.5, DM-12).
select ok(not has_table_privilege('authenticated', 'public.trip_changes', 'insert, update, delete'),
  'no client writes trip_changes');
select is(pg_temp.call('U-DRV', 'select null::jsonb',
    $p$update public.trip_changes set fields = '{"notes": [null, "Rewritten"]}' returning null::jsonb$p$) ->> 'message',
  'forbidden', 'not even the owner rewrites a change (DM-12)');
select is(pg_temp.call('U-DRV', 'select null::jsonb', 'delete from public.trip_changes returning null::jsonb') ->> 'message',
  'forbidden', 'nor deletes one');
select is(pg_temp.call('U-DRV', 'select null::jsonb', 'truncate public.trip_changes')
    ->> 'message', 'forbidden', 'nor truncates the table');

select * from finish();
rollback;
