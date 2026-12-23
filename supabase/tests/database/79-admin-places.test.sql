-- C07 part 3 (design 06 §9.7 "Places", §10; 02 §6.2.2; 08 §13): the places calls of the console, admin_upsert_place,
-- admin_set_place_active and admin_list_places. Who may execute them is the generated matrix; this file proves what they do.
-- Fictitious personas; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(58);
set local search_path = "$user", public, extensions;
-- The fixtures below are written by hand as the owner, past the triggers; the calls run with them on again.
set local session_replication_role = replica;

create function pg_temp.campus(p_code text) returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.code = p_code
$$;
-- One call as a persona (aal2 for ADM): its result as jsonb, or {state, message, detail} when it raises.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code, false, false);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
    v := jsonb_build_object('state', v_state, 'message', v_message, 'detail', v_detail);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.save(p_place jsonb, p_expected timestamptz default null, p_reason text default 'A reason of ten characters')
returns jsonb
language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_upsert_place(%L::jsonb, %L::timestamptz, %L)',
    p_place, p_expected, p_reason))
$$;
create function pg_temp.set_active(p_id uuid, p_active boolean, p_reason text default 'A reason of ten characters')
returns jsonb
language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_set_place_active(%L::uuid, %L::boolean, %L)', p_id, p_active, p_reason))
$$;
create function pg_temp.why(p_answer jsonb) returns text
language sql immutable as $$
  select coalesce((p_answer ->> 'message'), '?') || ':' || coalesce(nullif(p_answer ->> 'detail', '')::jsonb ->> 'field', '') || ':'
    || coalesce(nullif(p_answer ->> 'detail', '')::jsonb ->> 'rule', '')
$$;
create function pg_temp.stamp(p_id uuid) returns timestamptz
language sql stable as $$ select p.updated_at from public.places as p where p.id = p_id $$;
create function pg_temp.pt(p_lng numeric, p_lat numeric) returns jsonb
language sql immutable as $$
  select jsonb_build_object('type', 'Point', 'coordinates', jsonb_build_array(p_lng, p_lat))
$$;
-- A point p_dx degrees east and p_dy degrees north of a campus point.
create function pg_temp.near(p_code text, p_dx numeric, p_dy numeric) returns jsonb
language sql stable as $$
  select pg_temp.pt(round(extensions.st_x(c.location::extensions.geometry)::numeric + p_dx, 5),
    round(extensions.st_y(c.location::extensions.geometry)::numeric + p_dy, 5))
  from public.campuses as c where c.code = p_code
$$;
create function pg_temp.new_gate(p_over jsonb default '{}') returns jsonb
language sql stable as $$
  select jsonb_build_object('kind', 'campus_gate', 'campus_id', pg_temp.campus('CST'), 'name', 'Matrix main gate',
    'locality', 'Mar Roukos', 'district', 'Metn', 'location', pg_temp.near('CST', 0.002, 0)) || p_over
$$;
set local session_replication_role = origin; -- the triggers (the audit chain, the touch) run again
select coalesce(max(id), 0) as audit_before from private.audit_log \gset

-- 1. Create a gate at CST: active, tied to its campus, audited without a coordinate
create temp table created as select pg_temp.save(pg_temp.new_gate()) as dto;
select is((select dto ->> 'kind' || ':' || (dto ->> 'campus_code') || ':' || (dto ->> 'active') from created), 'campus_gate:CST:true',
  'a gate is created active, tied to its campus');
select ok((select dto ? 'id' and dto ? 'updated_at' and dto #>> '{location,type}' = 'Point' from created), 'the answer carries the id, the updated_at and the point');
select is((select a.action || ':' || a.entity || ':' || coalesce(a.reason, '') from private.audit_log as a
           where a.id > :audit_before order by a.id limit 1), 'place.create:place:A reason of ten characters', 'one place.create audit row with the reason');
select ok((select not (a.diff::text ~ '3[0-9]\.[0-9]|35\.[0-9]') from private.audit_log as a where a.id > :audit_before order by a.id limit 1),
  'the audit diff holds no coordinate');

-- 2. Create refusals, each with its field and rule
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate(jsonb_build_object('location', pg_temp.near('CST', 0, 0.0091))))), 'gate_too_far::',
  'a gate about 1010 m from its campus point is gate_too_far');
select is((pg_temp.save(pg_temp.new_gate(jsonb_build_object('location', pg_temp.near('CST', 0, 0.0091)))) ->> 'state'), 'PT400', 'gate_too_far is a 400');
select is((pg_temp.save(pg_temp.new_gate(jsonb_build_object('location', pg_temp.near('CST', 0, 0.0091)))) ->> 'detail')::jsonb ->> 'max_m', '1000',
  'gate_too_far names the 1000 m limit');
select ok(((pg_temp.save(pg_temp.new_gate(jsonb_build_object('location', pg_temp.near('CST', 0, 0.0091)))) ->> 'detail')::jsonb ->> 'distance_m')::int between 1000 and 1020,
  'gate_too_far says how far it is (about 1010 m)');
select is((pg_temp.save(pg_temp.new_gate(jsonb_build_object('location', pg_temp.near('CST', 0, 0.0089)))) ->> 'kind'), 'campus_gate',
  'a gate about 990 m away is accepted');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate() - 'campus_id')), 'invalid_input:campus_id:required_for_gate', 'a gate needs its campus');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate('{"kind": "landmark"}'))), 'invalid_input:campus_id:only_for_gate', 'a landmark has no campus');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate(jsonb_build_object('campus_id', gen_random_uuid())))), 'not_found::', 'an unknown campus');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate('{"name": "ab"}'))), 'invalid_input:name:text_3_to_120', 'a name under 3 characters');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate('{"name": " padded"}'))), 'invalid_input:name:text_3_to_120', 'a name that starts with a space');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate('{"locality": ""}'))), 'invalid_input:locality:text_1_to_120', 'an empty locality');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate('{"district": "Mars"}'))), 'invalid_input:district:one_of_the_list', 'a district outside the list');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate('{"kind": "home"}'))), 'invalid_input:kind:one_of_the_list', 'a kind outside the list');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate(jsonb_build_object('location', pg_temp.pt(37, 33.9))))), 'invalid_input:location:lebanon_box', 'a point outside the Lebanon box');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate('{"colour": "red"}'))), 'invalid_input:place:unknown_key', 'an unknown key');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate('{"active": false}'))), 'invalid_input:place:unknown_key', 'active is set by admin_set_place_active only');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate() - 'locality')), 'invalid_input:place:required_fields', 'a missing required field');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate(), null, 'short')), 'reason_required::', 'a reason under 10 characters');
select is(pg_temp.why(pg_temp.save(pg_temp.new_gate(), now())), 'invalid_input:expected_updated_at:none_on_create', 'a create carries no updated_at');

-- 3. Update: changed fields only, stale save, immutable kind and campus, the gate rule again
create temp table g as select (dto ->> 'id')::uuid as id from created;
select is((pg_temp.save(jsonb_build_object('id', (select id from g), 'name', 'Matrix renamed gate'), pg_temp.stamp((select id from g))) ->> 'name'),
  'Matrix renamed gate', 'an update with the stored updated_at saves');
select is((select a.diff from private.audit_log as a where a.action = 'place.update' order by a.id desc limit 1),
  '{"name": ["Matrix main gate", "Matrix renamed gate"]}'::jsonb, 'the audit diff holds the changed field only');
select is(pg_temp.why(pg_temp.save(jsonb_build_object('id', (select id from g), 'name', 'Other name'), pg_temp.stamp((select id from g)) - interval '1 second')),
  'version_conflict::', 'a stale updated_at is a version_conflict');
select is(pg_temp.why(pg_temp.save(jsonb_build_object('id', (select id from g), 'name', 'Other name'), null)), 'invalid_input:expected_updated_at:required', 'an update needs the updated_at');
select is(pg_temp.why(pg_temp.save(jsonb_build_object('id', (select id from g), 'name', 'Matrix renamed gate'), pg_temp.stamp((select id from g)))),
  'invalid_input:place:no_change', 'a save that changes nothing');
select is(pg_temp.why(pg_temp.save(jsonb_build_object('id', (select id from g), 'kind', 'landmark', 'name', 'Other name'), pg_temp.stamp((select id from g)))),
  'invalid_input:kind:immutable', 'the kind does not change');
select is(pg_temp.why(pg_temp.save(jsonb_build_object('id', (select id from g), 'campus_id', pg_temp.campus('CSM'), 'name', 'Other name'), pg_temp.stamp((select id from g)))),
  'invalid_input:campus_id:immutable', 'the campus does not change');
select is(pg_temp.why(pg_temp.save(jsonb_build_object('id', (select id from g), 'location', pg_temp.near('CST', 0, 0.0091)), pg_temp.stamp((select id from g)))),
  'gate_too_far::', 'moving a gate beyond 1000 m is gate_too_far');
select is((pg_temp.save(jsonb_build_object('id', (select id from g), 'location', pg_temp.near('CST', 0.004, 0)), pg_temp.stamp((select id from g))) ->> 'name'),
  'Matrix renamed gate', 'moving a gate within 1000 m saves');
select ok((select (a.diff -> 'moved_m' ->> 1)::int between 150 and 250 and not (a.diff::text ~ '3[0-9]\.[0-9]|35\.[0-9]')
           from private.audit_log as a where a.action = 'place.update' order by a.id desc limit 1), 'a move is logged in metres, without a coordinate');
select is((select p.locality || '|' || p.district || '|' || round(extensions.st_x(p.location::extensions.geometry)::numeric, 5)::text
           from public.places as p where p.id = (select id from g)),
  (select 'Mar Roukos|Metn|' || round(extensions.st_x(c.location::extensions.geometry)::numeric + 0.004, 5)::text from public.campuses as c where c.code = 'CST'),
  'an update stores the moved point (and the locality and district stay as they were)');
select is((pg_temp.save(jsonb_build_object('id', (select id from g), 'locality', 'Dekwaneh', 'district', 'Beirut', 'location', pg_temp.near('CST', -0.003, 0.001)),
    pg_temp.stamp((select id from g))) -> 'district')::text, '"Beirut"', 'an update of locality, district and point answers with the new district');
select is((select p.locality || '|' || p.district || '|' || round(extensions.st_x(p.location::extensions.geometry)::numeric, 5)::text
           from public.places as p where p.id = (select id from g)),
  (select 'Dekwaneh|Beirut|' || round(extensions.st_x(c.location::extensions.geometry)::numeric - 0.003, 5)::text from public.campuses as c where c.code = 'CST'),
  'an update stores the locality, the district and the point');
select is(pg_temp.why(pg_temp.save(jsonb_build_object('id', gen_random_uuid(), 'name', 'Nobody'), now())), 'not_found::', 'an unknown place is not_found');
select is((pg_temp.save(jsonb_build_object('id', (select id from g), 'name', 'Gate 12345678 north'), pg_temp.stamp((select id from g))) ->> 'name'),
  'Gate 12345678 north', 'a name with a long digit run saves (the audit diff withholds it)');
select is((select a.diff from private.audit_log as a where a.action = 'place.update' order by a.id desc limit 1),
  '{"name": ["Matrix renamed gate", "withheld"]}'::jsonb, 'a value the audit diff refuses is withheld');

-- The distance is checked when the point changes, not when it is posted back unchanged (a campus point moved since)
update public.campuses set location = extensions.st_setsrid(extensions.st_makepoint(35.65, 33.9), 4326)::extensions.geography where code = 'CST';
select is((pg_temp.save(jsonb_build_object('id', (select id from g), 'name', 'Matrix gate again',
    'location', (select extensions.st_asgeojson(p.location::extensions.geometry, 5)::jsonb from public.places as p where p.id = (select id from g))),
    pg_temp.stamp((select id from g))) ->> 'name'), 'Matrix gate again',
  'a rename that posts back the unchanged location is not checked against the distance again');
select is((pg_temp.save(jsonb_build_object('id', (select id from g), 'campus_id', upper((select p.campus_id::text from public.places as p where p.id = (select id from g))),
    'name', 'Matrix gate back'), pg_temp.stamp((select id from g))) ->> 'name'), 'Matrix gate back',
  'the campus id may be posted back in upper case');

-- 4. A landmark has no campus and no distance rule
create temp table lm as select pg_temp.save(jsonb_build_object('kind', 'landmark', 'name', 'Matrix landmark', 'locality', 'Kaslik', 'district', 'Kesrouan',
  'location', pg_temp.pt(35.62, 33.98))) as dto;
select is((select dto ->> 'kind' || ':' || coalesce(dto ->> 'campus_code', 'none') from lm), 'landmark:none', 'a landmark is created without a campus');

-- 5. Activate and deactivate: never a delete
select is((pg_temp.set_active((select id from g), false) ->> 'active'), 'false', 'a place is deactivated, and its row stays');
select is((select a.action || ':' || a.diff::text from private.audit_log as a where a.entity = 'place' order by a.id desc limit 1),
  'place.deactivate:{"active": [true, false]}', 'one place.deactivate audit row');
select is(pg_temp.why(pg_temp.set_active((select id from g), false)), 'invalid_input:active:no_change', 'deactivating a closed place changes nothing');
select is((pg_temp.set_active((select id from g), true) ->> 'active'), 'true', 'a place is activated again');
select is((select a.action from private.audit_log as a where a.entity = 'place' order by a.id desc limit 1), 'place.activate', 'one place.activate audit row');
select is(pg_temp.why(pg_temp.set_active(gen_random_uuid(), true)), 'not_found::', 'an unknown place is not_found');
select is(pg_temp.why(pg_temp.set_active((select id from g), false, 'short')), 'reason_required::', 'a short reason');
select is((select count(*) from public.places where id = (select id from g))::int, 1, 'nothing is deleted');

-- 6. The list: a moderator reads gates (inactive too) and places, nothing of a member
select is(pg_temp.set_active((select id from g), false) ->> 'active', 'false', 'one gate is closed for the list');
create temp table lst as select pg_temp.run_as('MOD', format('select public.admin_list_places(%L::uuid, null)', pg_temp.campus('CST'))) as r;
select is((select array_agg(x ->> 'name' order by n) from lst, jsonb_array_elements(r) with ordinality as e(x, n)),
  (select array_agg(x ->> 'name' order by x ->> 'name') from lst, jsonb_array_elements(r) as x), 'the list is ordered by name');
select is((select jsonb_array_length(r) from lst), 2, 'the list of a campus holds its two gates, the closed one too');
select is((select string_agg(distinct x ->> 'campus_code', ',') from lst, jsonb_array_elements(r) as x), 'CST', 'every row of a campus list is its own');
select ok((select (r -> 0) ?& array['id', 'name', 'kind', 'locality', 'district', 'location', 'campus_id', 'campus_code', 'active', 'updated_at'] from lst),
  'the list carries the form fields');
select ok((select not (r::text ~* '(user|driver|passenger|email|mail)') from lst), 'the list holds no member');
select is((select jsonb_array_length(pg_temp.run_as('MOD', 'select public.admin_list_places(null, ''landmark'')'))), 
  (select count(*)::int from public.places where kind = 'landmark'), 'the kind filter lists every landmark, closed ones included');
select is(pg_temp.run_as('U-ACC', 'select public.admin_list_places(null, null)') ->> 'message', 'forbidden', 'a member cannot read the list');

select * from finish();
rollback;
