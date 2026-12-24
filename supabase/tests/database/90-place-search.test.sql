-- B94 (review-log X7-5; 05 M17): public.search_places(p_query), and the town and village names (kind 'locality') that
-- only this search reads: every other reader of places shows what it showed before. Who may execute it is the
-- generated matrix (supabase/tests/rpc/search_places). Fictitious places; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(50);
set local search_path = "$user", public, extensions;

create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, false, false);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.search(p_query text, p_code text default 'U-REQ') returns jsonb
language sql as $$ select pg_temp.run_as(p_code, format('select public.search_places(%L)', p_query)) $$;
create function pg_temp.names(p_dto jsonb) returns text[]
language sql immutable as $$
  select coalesce(array_agg(e ->> 'name' order by n), '{}') from jsonb_array_elements(p_dto) with ordinality as t (e, n)
$$;

-- Made-up places near Beirut, with names no seed has. A campus gate and a closed place are never found.
insert into public.places (id, name, kind, location, locality, district, campus_id, active)
select v.id::uuid, v.name, v.kind::public.place_kind,
  extensions.st_setsrid(extensions.st_makepoint(v.lng, v.lat), 4326)::extensions.geography, v.locality, 'Metn',
  case when v.kind = 'campus_gate' then (select c.id from public.campuses as c where c.code = 'CST') end, v.active
from (values
  ('b9400000-0000-4000-8000-000000000003', 'Zeb Quarry', 'locality', 35.6001, 33.9001, 'Zeb Hills', true),
  ('b9400000-0000-4000-8000-000000000002', 'Zéb Quarry Bridge', 'landmark', 35.6002, 33.9002, 'Zeb Hills', true),
  ('b9400000-0000-4000-8000-000000000001', 'Old Zeb Quarry', 'meeting_point', 35.6003, 33.9003, 'Zeb Hills', true),
  ('b9400000-0000-4000-8000-000000000004', 'Zeb Quarry Gate', 'campus_gate', 35.6004, 33.9004, 'Zeb Hills', true),
  ('b9400000-0000-4000-8000-000000000005', 'Zeb Quarry Closed', 'landmark', 35.6005, 33.9005, 'Zeb Hills', false),
  ('b9400000-0000-4000-8000-000000000006', 'Qq_Pass', 'highway_exit', 35.6006, 33.9006, 'Nowhere', true),
  ('b9400000-0000-4000-8000-000000000007', 'QqxPass', 'highway_exit', 35.6007, 33.9007, 'Nowhere', true),
  ('b9400000-0000-4000-8000-000000000008', 'Xx Bain-es-Sourd', 'locality', 35.6008, 33.9008, 'Xx', true),
  ('b9400000-0000-4000-8000-000000000009', 'Vvjounieh', 'locality', 35.6009, 33.9009, 'Vv', true),
  ('b9400000-0000-4000-8000-00000000000a', 'Ww\Back', 'landmark', 35.6010, 33.9010, 'Ww', true),
  ('b9400000-0000-4000-8000-00000000000b', 'Zeb Quarry Abroad', 'landmark', 35.0000, 33.9011, 'Zeb Hills', true),
  ('b9400000-0000-4000-8000-00000000000c', 'Zeb Quarry North', 'landmark', 35.6012, 35.5000, 'Zeb Hills', true),
  ('b9400000-0000-4000-8000-00000000000d', 'Jounville', 'locality', 35.6013, 33.9013, 'Jj', true),
  ('b9400000-0000-4000-8000-00000000000e', 'O''Kkvo Cross', 'landmark', 35.6014, 33.9014, 'Jj', true),
  ('b9400000-0000-4000-8000-00000000000f', 'Beit Ffaraq', 'locality', 35.6015, 33.9015, 'Ff', true),
  ('b9400000-0000-4000-8000-000000000010', 'Beit Ggomsu', 'locality', 35.6016, 33.9016, 'Gg', true),
  ('b9400000-0000-4000-8000-000000000011', 'Mmkzay Hollow', 'locality', 35.6017, 33.9017, 'Mm', true),
  ('b9400000-0000-4000-8000-000000000012', 'Pptaver', 'landmark', 35.6018, 33.9018, 'Pp', false),
  ('b9400000-0000-4000-8000-000000000013', 'Pptaver', 'campus_gate', 35.6019, 33.9019, 'Pp', true),
  ('b9400000-0000-4000-8000-000000000014', 'Pptaver', 'landmark', 35.0000, 33.9020, 'Pp', true),
  ('b9400000-0000-4000-8000-000000000015', 'Pptaver', 'landmark', 35.6021, 35.5000, 'Pp', true),
  ('b9400000-0000-4000-8000-000000000016', 'Ttbatroun', 'locality', 35.6022, 33.9022, 'Tt', true),
  ('b9400000-0000-4000-8000-000000000017', 'Ttbatroun Harbour', 'landmark', 35.6023, 33.9023, 'Tt', true),
  ('b9400000-0000-4000-8000-000000000018', 'Rrom', 'locality', 35.6024, 33.9024, 'Rr', true),
  ('b9400000-0000-4000-8000-000000000019', 'Rromy', 'locality', 35.6025, 33.9025, 'A Much Longer Area Name', true),
  ('b9400000-0000-4000-8000-00000000001a', 'Deir el Sshmar', 'locality', 35.6026, 33.9026, 'Ss', true),
  ('b9400000-0000-4000-8000-00000000001b', 'Kkfar Chimma', 'locality', 35.6027, 33.9027, 'Kk', true),
  ('b9400000-0000-4000-8000-00000000001c', 'Ain Qqoubel', 'locality', 35.6028, 33.9028, 'Qc', true),
  ('b9400000-0000-4000-8000-00000000001d', 'Beit Qqoubel', 'locality', 35.6029, 33.9029, 'Qc', true),
  ('b9400000-0000-4000-8000-00000000001e', 'Beit Wwri', 'locality', 35.6030, 33.9030, 'Ww', true),
  ('b9400000-0000-4000-8000-00000000001f', 'Ain Jjimas', 'locality', 35.6031, 33.9031, 'Jm', true),
  ('b9400000-0000-4000-8000-000000000020', 'Deir Jjimas', 'locality', 35.6032, 33.9032, 'Jm', true),
  ('b9400000-0000-4000-8000-000000000021', 'Beit Llemri', 'locality', 35.6033, 33.9033, 'Ll', true)
) as v (id, name, kind, lng, lat, locality, active);

select is(pg_temp.search('zeb quarry') ->> 'message', 'invalid_input', 'refused while features.place_search is off');
update public.app_settings set value = 'true' where key = 'features.place_search';

select is(pg_temp.names(pg_temp.search('zeb quarry')),
  array['Zeb Quarry', 'Zéb Quarry Bridge', 'Old Zeb Quarry'],
  'accents and case folded; names that start with the words first, the shorter first; no gate, nothing closed');
select is(pg_temp.search('  ZÉB quarry  ') #> '{0}',
  '{"id": "b9400000-0000-4000-8000-000000000003", "name": "Zeb Quarry", "kind": "locality", "locality": "Zeb Hills",
    "district": "Metn",
    "point": {"lat": 33.9001, "lng": 35.6001}}'::jsonb, 'a label, its kind, its area and its point; no address');
select is(jsonb_array_length(pg_temp.search('zeb hills')), 3, 'the area is searched too');
select is(pg_temp.names(pg_temp.search('q_p')), array['Qq_Pass'], 'an underscore is a letter, not a wildcard');
select is(pg_temp.search('q%p'), '[]'::jsonb, 'a percent sign is a letter');
select is(pg_temp.search('z') ->> 'message', 'invalid_input', 'one character is too short');
select is(pg_temp.search(repeat('a', 61)) ->> 'message', 'invalid_input', '61 are too many');
select is(pg_temp.search(null) ->> 'message', 'invalid_input', 'nothing typed');

select is(pg_temp.names(pg_temp.search('xx bain  es sourd')), array['Xx Bain-es-Sourd'],
  'hyphens and repeated spaces read as one space');
select is(pg_temp.names(pg_temp.search('vvjouniyeh')), array['Vvjounieh'], 'a close spelling is found');
select is(pg_temp.search('vvzzkkqq'), '[]'::jsonb, 'something unlike any name finds nothing');
select is(pg_temp.names(pg_temp.search('beit ffaraq')), array['Beit Ffaraq'],
  'a name that is there is offered alone, not with others that share a word');
select is(pg_temp.search('beit xxxx'), '[]'::jsonb, 'a shared first word is not a close spelling');
select is(pg_temp.names(pg_temp.search('beit ffarak')), array['Beit Ffaraq'],
  'a close whole name is, and only the close one');
select is(pg_temp.search('mmkz hollwo') -> 0 ->> 'name', 'Mmkzay Hollow', 'two slips in a long name');
select is(pg_temp.search('jounx'), '[]'::jsonb, 'too little in common');
select is(pg_temp.search('rrot'), '[]'::jsonb, 'four letters are not guessed at');
select is(pg_temp.names(pg_temp.search('rromi')), array['Rrom', 'Rromy'],
  'five letters are, against the name alone and not its area');
select is(pg_temp.search('deir el xxxx'), '[]'::jsonb, 'two shared first words are not a close spelling');
select is(pg_temp.names(pg_temp.search('deir el sshmer')), array['Deir el Sshmar'], 'what follows them is judged');
select is(pg_temp.names(pg_temp.search('kkfarchima')), array['Kkfar Chimma'], 'a name typed in one word');
select is(pg_temp.names(pg_temp.search('deirelsshmar')), array['Deir el Sshmar'], 'three words typed in one');
select is(pg_temp.search('beit wwllat'), '[]'::jsonb, 'one word needs a closer score than what follows a first word');
select is(pg_temp.names(pg_temp.search('beit qqoubell')), array['Beit Qqoubel', 'Ain Qqoubel'],
  'at the same score, the name with the typed first word comes first');
select is(pg_temp.names(pg_temp.search('dayr jjimas')), array['Deir Jjimas', 'Ain Jjimas'],
  'a real tie: the name closest as typed comes first');
select is(pg_temp.names(pg_temp.search('beitllemry')), array['Beit Llemri'], 'a misspelling typed in one word');
select is(pg_temp.names(pg_temp.search('ttbatroun harbor')), array['Ttbatroun Harbour', 'Ttbatroun'],
  'the closer spelling first, though its name is longer');
select is(pg_temp.search('pptavar'), '[]'::jsonb, 'a close spelling finds no gate, nothing closed, nothing abroad');
select is(pg_temp.names(pg_temp.search('o kkvo')), array['O''Kkvo Cross'], 'an apostrophe reads as a space');
select is(pg_temp.names(pg_temp.search(U&'o\2019kkvo')), array['O''Kkvo Cross'], 'typed either way');
select is(pg_temp.search('a-') ->> 'message', 'invalid_input', 'one letter and a hyphen is one letter');
select is(pg_temp.names(pg_temp.search('ww\b')), array['Ww\Back'], 'a backslash is a letter');
select is(pg_temp.search(U&'\0301\0301') ->> 'message', 'invalid_input', 'two accents alone are not two letters');

insert into public.places (name, kind, location, locality, district)
select 'Yy Stop ' || n, 'meeting_point', extensions.st_setsrid(extensions.st_makepoint(35.61, 33.91), 4326)::extensions.geography,
  'Yy', 'Metn' from generate_series(1, 12) as n;
select is(jsonb_array_length(pg_temp.search('yy stop')), 8, 'at most 8');
select is(jsonb_array_length(pg_temp.search('yy stob 1')), 8, 'at most 8 close spellings too');

-- Localities stay out of everything else. Around this spot only the locality and nothing else is within 5 km.
insert into public.places (id, name, kind, location, locality, district)
values ('b9400000-0000-4000-8000-0000000000f1', 'Zz Village', 'locality',
  extensions.st_setsrid(extensions.st_makepoint(36.40, 34.40), 4326)::extensions.geography, 'Zz Wider Area', 'Other');
select is(private.point_area(extensions.st_setsrid(extensions.st_makepoint(36.40, 34.40), 4326)::extensions.geography)
  ->> 'locality', null, 'a locality row does not label an area');
select ok(pg_temp.run_as('U-REQ', format('select public.list_places(%L)',
    (select c.id from public.campuses as c where c.code = 'CST')))::text !~ '"Zz Village"|"Zeb Quarry"',
  'nor is it in the pin screen''s list');
select ok(pg_temp.run_as('MOD', 'select public.admin_list_places()')::text !~ 'Zz Village',
  'nor in the console''s places');
select is(pg_temp.run_as('MOD', 'select public.admin_list_places(null, ''locality'')'), '[]'::jsonb,
  'asked for by kind, the console still has none');
create function pg_temp.upsert(p_kind text) returns text
language plpgsql
as $$
declare
  v_detail text;
begin
  perform tests.authenticate_as('ADM', false, false);
  perform public.admin_upsert_place(jsonb_build_object('kind', p_kind, 'name', 'Added ' || p_kind, 'locality', 'A',
    'district', 'Metn', 'location', jsonb_build_object('type', 'Point', 'coordinates', jsonb_build_array(35.6, 33.9))),
    null, 'a made-up reason');
  perform pg_catalog.set_config('role', 'postgres', true);
  return 'added';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  perform pg_catalog.set_config('role', 'postgres', true);
  return sqlerrm || ' ' || coalesce(v_detail::jsonb ->> 'field', '');
end;
$$;
select is(pg_temp.upsert('landmark'), 'added', 'the console adds a landmark this way');
select is(pg_temp.upsert('locality'), 'invalid_input kind', 'but not a locality');
select is(pg_temp.run_as('ADM', $q$select public.admin_set_place_active('b9400000-0000-4000-8000-0000000000f1', false,
    'a made-up reason')$q$) ->> 'message', 'not_found', 'nor close one');
select is(pg_temp.run_as('ADM', $q$select public.admin_upsert_place('{"id": "b9400000-0000-4000-8000-0000000000f1",
    "name": "Renamed"}', null, 'a made-up reason')$q$) ->> 'message', 'not_found', 'nor change one');
select is((select count(*)::int from public.places where id = 'b9400000-0000-4000-8000-0000000000f1' and active
  and name = 'Zz Village'), 1, 'the row is as it was');

-- A stop beside a locality and nothing else: its labels are empty, and it is not snapped onto the locality.
set local session_replication_role = replica;
update public.trip_stops set point = extensions.st_setsrid(extensions.st_makepoint(36.40, 34.40), 4326)::extensions.geography
where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind = 'pickup';
set local session_replication_role = origin;
select is((select count(*)::int
  from unnest(array['area', 'exact', 'snapped']) as m (mode),
    jsonb_array_elements(private.stop_view('a2800000-0000-4000-8000-000000000001', m.mode)) as e (stop)
  where e.stop::text ~ 'Zz'), 0, 'no stop view names the locality, in any mode');
select ok((select count(*) from jsonb_array_elements(private.stop_view('a2800000-0000-4000-8000-000000000001', 'snapped'))
    as e (stop) where (e.stop #>> '{point,lng}')::numeric = 36.4014) >= 1, 'it is rounded to the grid, as a stop with no place near');

create function pg_temp.pin_label(p_lat double precision) returns text
language sql as $$
  select svc.pin_context((select c.id from public.campuses as c where c.code = 'CST'), p_lat, 36.40) ->> 'place_label'
$$;
create function pg_temp.quote_label(p_lat double precision) returns text
language sql as $$
  select svc.quote_context((select c.id from public.campuses as c where c.code = 'CST'), p_lat, 36.40, now())
    ->> 'home_label'
$$;
-- On the locality, its wider area would be the label; 10 km away, its district would be.
select is(array[pg_temp.pin_label(34.40), pg_temp.pin_label(34.49)], array['Lebanon', 'Lebanon'],
  'a pin''s label takes nothing from a locality, near or far');
select is(array[pg_temp.quote_label(34.40), pg_temp.quote_label(34.49)], array['Lebanon', 'Lebanon'],
  'nor does a quote''s');

-- 60 searches a minute.
delete from private.rate_limit_counters;
select pg_temp.search('zeb quarry') from generate_series(1, 60);
select is(pg_temp.search('zeb quarry') ->> 'message', 'rate_limited', 'the 61st search in a minute is refused');

select * from finish();
rollback;
