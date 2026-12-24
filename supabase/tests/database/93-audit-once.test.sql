-- B20 done-list 1 (design 06 R-4, §17): each save of a campus, a place or a legal document writes exactly one audit row.
-- 78, 79 and 80 read the newest or the first row of a save; here every row a save adds is counted. All names are fictitious.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(16);
set local search_path = "$user", public, extensions;

create function pg_temp.campus(p_code text) returns uuid
language sql stable as $$ select c.id from public.campuses as c where c.code = p_code $$;
create function pg_temp.pt(p_lng numeric, p_lat numeric) returns jsonb
language sql immutable as $$
  select jsonb_build_object('type', 'Point', 'coordinates', jsonb_build_array(p_lng, p_lat))
$$;
-- Runs one save as the admin and names every audit row it added, as 'action entity'. A refused save raises, so it
-- can never pass as a save that wrote nothing.
create function pg_temp.added(p_sql text) returns text
language plpgsql as $$
declare
  v_before bigint;
  v_rows text;
begin
  select coalesce(max(a.id), 0) into v_before from private.audit_log as a;
  perform tests.authenticate_as('ADM', false, false);
  execute p_sql;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  select coalesce(string_agg(a.action || ' ' || a.entity, ', ' order by a.id), 'none') into v_rows
  from private.audit_log as a where a.id > v_before;
  return v_rows;
end;
$$;
create function pg_temp.campus_sql(p_campus jsonb) returns text
language sql stable as $$
  select format('select public.admin_upsert_campus(%L::jsonb, %L::timestamptz, %L)', p_campus,
    (select c.updated_at from public.campuses as c where c.id = (p_campus ->> 'id')::uuid), 'A reason of ten characters')
$$;
create function pg_temp.place_sql(p_place jsonb) returns text
language sql stable as $$
  select format('select public.admin_upsert_place(%L::jsonb, %L::timestamptz, %L)', p_place,
    (select p.updated_at from public.places as p where p.id = (p_place ->> 'id')::uuid), 'A reason of ten characters')
$$;
create function pg_temp.gate() returns uuid
language sql stable as $$ select p.id from public.places as p where p.name like 'Matrix % gate' $$;
create function pg_temp.active_sql(p_active boolean) returns text
language sql stable as $$
  select format('select public.admin_set_place_active(%L::uuid, %L::boolean, %L)', pg_temp.gate(), p_active,
    'A reason of ten characters')
$$;
create function pg_temp.publish_sql(p_kind text, p_version text) returns text
language sql immutable as $$
  select format('select public.admin_publish_legal_document(%L, %L, %L, %L, %L)', p_kind, p_version, 'Matrix test text',
    E'# Test\n\nA fictitious text.', 'A reason of ten characters')
$$;

-- Campuses.
select is(pg_temp.added(pg_temp.campus_sql(jsonb_build_object('code', 'MXC', 'name', 'Matrix test campus',
    'short_name', 'MXC test', 'address', 'A fictitious street', 'location', pg_temp.pt(35.6, 33.9)))),
  'campus.create campus', 'a new campus: one row');
select is(pg_temp.added(pg_temp.campus_sql(jsonb_build_object('id', pg_temp.campus('MXC'), 'name', 'Renamed matrix campus'))),
  'campus.update campus', 'a renamed campus: one row');
select is(pg_temp.added(pg_temp.campus_sql(jsonb_build_object('id', pg_temp.campus('MXC'), 'location', pg_temp.pt(35.601, 33.9)))),
  'campus.update campus', 'a moved campus: one row');
select is(pg_temp.added(pg_temp.campus_sql(jsonb_build_object('id', pg_temp.campus('MXC'), 'active', true))),
  'campus.update campus', 'an opened campus: one row');
select is(pg_temp.added(pg_temp.campus_sql(jsonb_build_object('id', pg_temp.campus('MXC'), 'active', false))),
  'campus.update campus', 'a closed campus: one row');

-- Places.
select is(pg_temp.added(pg_temp.place_sql(jsonb_build_object('kind', 'campus_gate', 'campus_id', pg_temp.campus('CST'),
    'name', 'Matrix main gate', 'locality', 'Mar Roukos', 'district', 'Metn',
    'location', (select pg_temp.pt(round(extensions.st_x(c.location::extensions.geometry)::numeric + 0.002, 5),
      round(extensions.st_y(c.location::extensions.geometry)::numeric, 5))
      from public.campuses as c where c.code = 'CST')))),
  'place.create place', 'a new place: one row');
select is(pg_temp.added(pg_temp.place_sql(jsonb_build_object('id', pg_temp.gate(), 'name', 'Matrix renamed gate'))),
  'place.update place', 'a renamed place: one row');
select is(pg_temp.added(pg_temp.active_sql(false)), 'place.deactivate place', 'a deactivated place: one row');
select is(pg_temp.added(pg_temp.active_sql(true)), 'place.activate place', 'an activated place: one row');

-- Legal documents: each kind, the two that ask members to accept again included.
select is(pg_temp.added(pg_temp.publish_sql('licences', 'licences@v90')), 'legal_document.publish legal_document',
  'published licences: one row');
select is(pg_temp.added(pg_temp.publish_sql('live_location_notice', 'live_location@v90')),
  'legal_document.publish legal_document', 'a published live-location notice: one row');
select is(pg_temp.added(pg_temp.publish_sql('wallet_terms', 'wallet_terms@v90')), 'legal_document.publish legal_document',
  'published wallet terms: one row');
select is(pg_temp.added(pg_temp.publish_sql('charter', 'charter@v90')), 'legal_document.publish legal_document',
  'a published charter: one row');
-- A charter asks every member to accept again, the admin included: the admin is onboarded again, as after accepting.
update public.profile_private set onboarded_at = now()
where user_id = (select p.user_id from tests.personas as p where p.code = 'ADM');
select is(pg_temp.added(pg_temp.publish_sql('privacy_notice', 'privacy@v90')), 'legal_document.publish legal_document',
  'a published privacy notice: one row');

-- Every kind of save the console offers for the three is above: a new one must be added here.
select is((select string_agg(p.proname, ' ' order by p.proname) from pg_catalog.pg_proc as p
    where p.pronamespace = 'public'::regnamespace and p.provolatile = 'v'
      and p.proname ~ '^admin_.*(campus|place|legal)'),
  'admin_publish_legal_document admin_set_place_active admin_upsert_campus admin_upsert_place',
  'these four are every staff save of a campus, a place or a legal document');

select is((select count(*) from private.audit_log as a
    where a.action ~ '^(campus|place|legal_document)\.'
      and a.id >= (select min(b.id) from private.audit_log as b where b.action = 'campus.create' and b.entity_id = pg_temp.campus('MXC')::text)
      and a.actor_id is distinct from (select p.user_id from tests.personas as p where p.code = 'ADM')), 0::bigint,
  'and each of those rows names the admin who saved');

select * from finish();
rollback;
