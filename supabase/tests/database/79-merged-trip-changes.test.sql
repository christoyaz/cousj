-- B36 (design 05 M32, 03 §4.2; 02 §6.3.5): get_last_trip_change merges every change the passenger has not kept
-- since (edit_seq above the booking's edit_seq_seen), field by field, from the first old value to the last new one,
-- so a note edit after a departure edit no longer hides the departure move. A field that ends where it began is
-- left out; a pin distance is the sum of the moves; the answer's edit_seq and change_id are the last change's, which
-- is what Keep my seat sends. The passenger still reads only rows made while the seat is live and after it was
-- confirmed, so the merge shows nothing a single change did not already show. The driver still reads the last
-- change alone. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(12);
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


-- One change of T1 as the owner (the seat's fixture is confirmed one day ago, edit_seq_seen 1).
create function pg_temp.seed(p_seq integer, p_fields jsonb, p_age interval default interval '0') returns void
language plpgsql as $$
begin
  update public.trips set edit_seq = greatest(edit_seq, p_seq) where id = 'a2800000-0000-4000-8000-000000000001';
  insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields, created_at)
  select t.id, p_seq, t.driver_id, 'member', p_fields, now() - p_age
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
end;
$$;

-- What the passenger (or the driver) reads of the seat's changes, without the ids and the pickup time.
create function pg_temp.read(p_code text, p_setup text) returns jsonb
language sql as $$
  select (pg_temp.call(p_code, $s$select public.get_last_trip_change('a3300000-0000-4000-8000-000000000001')$s$,
    'select null::jsonb', p_setup) -> 'ok') - 'change_id' - 'created_at' - 'new_pickup_eta_at'
$$;

-- 1. Two unseen changes: the departure move and then a note.
select is(pg_temp.read('U-ACC', $s$select pg_temp.seed(2, '{"departure_at": ["2026-12-30T07:00:00+00:00", "2026-12-30T07:30:00+00:00"]}');
    select pg_temp.seed(3, '{"notes": [null, "Kaslik corner"]}')$s$),
  '{"edit_seq": 3, "acknowledged": false, "fields": [
    {"name": "departure_at", "old": "2026-12-30T07:00:00+00:00", "new": "2026-12-30T07:30:00+00:00"},
    {"name": "notes", "old": null, "new": "Kaslik corner"}]}'::jsonb,
  'a note edit after a departure edit keeps the departure move in the answer');

-- 2. The same field twice: the first old value to the last new one.
select is(pg_temp.read('U-ACC', $s$select pg_temp.seed(2, '{"departure_at": ["2026-12-30T07:00:00+00:00", "2026-12-30T07:30:00+00:00"]}');
    select pg_temp.seed(3, '{"notes": [null, "Kaslik corner"]}');
    select pg_temp.seed(4, '{"departure_at": ["2026-12-30T07:30:00+00:00", "2026-12-30T08:00:00+00:00"]}')$s$),
  '{"edit_seq": 4, "acknowledged": false, "fields": [
    {"name": "departure_at", "old": "2026-12-30T07:00:00+00:00", "new": "2026-12-30T08:00:00+00:00"},
    {"name": "notes", "old": null, "new": "Kaslik corner"}]}'::jsonb,
  'a field edited twice reads from its first old value to its last new value');

-- 3. A field that ends where it began is left out, and so is a seat count that came back.
select is(pg_temp.read('U-ACC', $s$select pg_temp.seed(2, '{"departure_at": ["2026-12-30T07:00:00+00:00", "2026-12-30T07:30:00+00:00"], "seats_total": [3, 4]}');
    select pg_temp.seed(3, '{"departure_at": ["2026-12-30T07:30:00+00:00", "2026-12-30T07:00:00+00:00"], "seats_total": [4, 3]}')$s$),
  '{"edit_seq": 3, "acknowledged": false, "fields": []}'::jsonb,
  'fields that came back to their old value are left out (the trip still changed: an empty list)');

-- 4. A change the passenger kept is not merged again.
select is(pg_temp.read('U-ACC', $s$select pg_temp.seed(2, '{"departure_at": ["2026-12-30T07:00:00+00:00", "2026-12-30T07:30:00+00:00"]}');
    select pg_temp.seed(3, '{"notes": [null, "Kaslik corner"]}');
    update public.bookings set edit_seq_seen = 2 where id = 'a3300000-0000-4000-8000-000000000001'$s$),
  '{"edit_seq": 3, "acknowledged": false, "fields": [{"name": "notes", "old": null, "new": "Kaslik corner"}]}'::jsonb,
  'only the changes after the one the passenger kept are read');

-- 5. All kept: the last change alone, acknowledged (as before).
select is(pg_temp.read('U-ACC', $s$select pg_temp.seed(2, '{"departure_at": ["2026-12-30T07:00:00+00:00", "2026-12-30T07:30:00+00:00"]}');
    select pg_temp.seed(3, '{"notes": [null, "Kaslik corner"]}');
    update public.bookings set edit_seq_seen = 3 where id = 'a3300000-0000-4000-8000-000000000001'$s$),
  '{"edit_seq": 3, "acknowledged": true, "fields": [{"name": "notes", "old": null, "new": "Kaslik corner"}]}'::jsonb,
  'with every change kept, the last one is read alone and acknowledged');

-- 6. A change made before the seat was confirmed never joins the merge: its old value stays unseen.
select is(pg_temp.read('U-ACC', $s$select pg_temp.seed(2, '{"notes": [null, "Mid"]}', interval '2 days');
    select pg_temp.seed(3, '{"notes": ["Mid", "Kaslik corner"]}')$s$),
  '{"edit_seq": 3, "acknowledged": false, "fields": [{"name": "notes", "old": "Mid", "new": "Kaslik corner"}]}'::jsonb,
  'a note replaced before the seat was confirmed adds no old value to the merge');
select is(pg_temp.read('U-ACC', $s$select pg_temp.seed(2, '{"departure_at": ["2026-12-30T07:00:00+00:00", "2026-12-30T07:30:00+00:00"]}', interval '2 days');
    select pg_temp.seed(3, '{"notes": [null, "Kaslik corner"]}')$s$),
  '{"edit_seq": 3, "acknowledged": false, "fields": [{"name": "notes", "old": null, "new": "Kaslik corner"}]}'::jsonb,
  'nor does a field edited only before the seat was confirmed');

-- 7. The driver reads the last change alone.
select is(pg_temp.read('U-DRV', $s$select pg_temp.seed(2, '{"departure_at": ["2026-12-30T07:00:00+00:00", "2026-12-30T07:30:00+00:00"]}');
    select pg_temp.seed(3, '{"notes": [null, "Kaslik corner"]}')$s$),
  '{"edit_seq": 3, "acknowledged": false, "fields": [{"name": "notes", "old": null, "new": "Kaslik corner"}]}'::jsonb,
  'the driver still reads the last change alone');

-- 8. A pin's distance has no old value: the moves add up.
select is(pg_temp.read('U-ACC', $s$select pg_temp.seed(2, '{"home_pin_moved_m": 40}');
    select pg_temp.seed(3, '{"home_pin_moved_m": 60}')$s$),
  '{"edit_seq": 3, "acknowledged": false, "fields": [{"name": "home_pin_moved_m", "old": null, "new": 100}]}'::jsonb,
  'a moved pin is the sum of its moves, as a distance only');

-- 9. The ids are the last change's (what Keep my seat sends), the driver gets no pickup time, a block hides it all.
select ok((select r -> 'ok' -> 'change_id' = r -> 'probe' and r -> 'probe' is not null from (
    select pg_temp.call('U-ACC', $s$select public.get_last_trip_change('a3300000-0000-4000-8000-000000000001')$s$,
      $p$select to_jsonb(max(c.id)) from public.trip_changes as c where c.trip_id = 'a2800000-0000-4000-8000-000000000001'$p$,
      $s$select pg_temp.seed(2, '{"notes": [null, "Kaslik corner"]}'); select pg_temp.seed(3, '{"seats_total": [3, 4]}')$s$) as r) as x),
  'the answer carries the last change''s id');
select is(pg_temp.call('U-DRV', $s$select public.get_last_trip_change('a3300000-0000-4000-8000-000000000001')$s$,
    'select null::jsonb', $s$select pg_temp.seed(2, '{"notes": [null, "Kaslik corner"]}')$s$) -> 'ok' -> 'new_pickup_eta_at',
  'null'::jsonb, 'the driver reads no passenger pickup time');
select is(pg_temp.call('U-ACC', $s$select public.get_last_trip_change('a3300000-0000-4000-8000-000000000001')$s$,
    'select null::jsonb', format($s$select pg_temp.seed(2, '{"notes": [null, "Kaslik corner"]}');
      insert into public.blocks (blocker_id, blocked_id) values (%L, %L)$s$,
      pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'))) ->> 'message', 'not_found',
  'across a block the changes are not_found, for the passenger');

select * from finish();
rollback;
