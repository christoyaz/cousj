-- The member's home point (02 S0-124b): an owner-only private row, used only to pre-fill points. The member sets,
-- reads and removes it through two RPCs; no client reads the table; it goes into their own export and is deleted
-- as soon as they ask to delete the account. Fictitious people and points; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(24);
set local search_path = "$user", public, extensions;

create function pg_temp.run_as(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql;
    perform pg_catalog.set_config('role', 'postgres', true);
    return 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v_state || ':' || v_message;
end;
$$;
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
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- A drive quoted and not published, as Offer a ride asks on its own with the point filled in.
create function pg_temp.draft(p_code text) returns void
language sql as $$
  insert into private.route_quotes (mode, requested_by, inputs_hash, stops, route_line, distance_m, duration_s,
    detour_m, detour_s, provider, expires_at)
  values ('publish', pg_temp.uid(p_code), repeat('a', 64), '[]', 'SRID=4326;LINESTRING(35.62 33.98, 35.55 33.85)',
    1000, 100, 0, 0, 'osrm', now() + interval '15 minutes')
$$;
create function pg_temp.drafts(p_code text) returns bigint
language sql as $$
  select count(*) from private.route_quotes as q where q.requested_by = pg_temp.uid(p_code) and q.mode = 'publish'
$$;
create function pg_temp.get(p_code text) returns jsonb
language sql as $$ select pg_temp.result_as(p_code, 'select public.get_my_home_point()') $$;

select is(pg_temp.get('U-DRV'), '{"home": null}'::jsonb, 'a member with no home point reads none');
select is(pg_temp.result_as('U-DRV', 'select public.set_my_home_point(33.98, 35.62)'),
  '{"home": {"lat": 33.98, "lng": 35.62}}'::jsonb, 'setting it answers what was stored');
select is(pg_temp.get('U-DRV'), '{"home": {"lat": 33.98, "lng": 35.62}}'::jsonb, 'and it reads back');
select is(pg_temp.get('U-ACC'), '{"home": null}'::jsonb, 'another member never reads it');
select is(pg_temp.result_as('U-DRV', 'select public.set_my_home_point(33.9, 35.5)') -> 'home' ->> 'lat', '33.9',
  'setting again replaces it');
select is((select count(*) from private.home_points where user_id = pg_temp.uid('U-DRV')), 1::bigint,
  'one row per member');

select is(pg_temp.run_as('U-DRV', 'select public.set_my_home_point(48.85, 2.35)'), 'PT400:pin_out_of_area',
  'a point outside Lebanon is refused');
select is(pg_temp.run_as('U-DRV', 'select public.set_my_home_point(33.9, null)'), 'PT400:invalid_input',
  'half a point is refused');
select is(pg_temp.run_as('U-DRV', $q$select public.set_my_home_point('NaN', 35.5)$q$), 'PT400:pin_out_of_area',
  'a latitude that is no number is refused');
select is(pg_temp.run_as('U-NEW', 'select public.set_my_home_point(33.9, 35.5)'), 'PT403:account_inactive',
  'a member who has not finished Before you start is refused');
select is(pg_temp.run_as('U-SUS', 'select public.get_my_home_point()'), 'PT403:account_inactive',
  'a suspended member is refused');
select is(pg_temp.run_as('U-DRV', 'select * from private.home_points'), '42501:permission denied for table home_points',
  'no client reads the table');
select ok(not has_function_privilege('anon', 'public.get_my_home_point()', 'execute')
  and not has_function_privilege('anon', 'public.set_my_home_point(double precision, double precision)', 'execute'),
  'a signed-out caller has neither');

-- "Kept until you remove it": no unpublished quote keeps a copy.
select pg_temp.draft('U-DRV');
select pg_temp.draft('U-ACC');
select is(pg_temp.result_as('U-DRV', 'select public.set_my_home_point(null, null)'), '{"home": null}'::jsonb,
  'two nulls remove it');
select is((select count(*) from private.home_points where user_id = pg_temp.uid('U-DRV')), 0::bigint,
  'and no row is left');
select is(pg_temp.drafts('U-DRV') || ',' || pg_temp.drafts('U-ACC'), '0,1',
  'their unpublished quotes go with it, nobody else''s');

-- The export: the member's own point, only theirs.
select pg_temp.result_as('U-DRV', 'select public.set_my_home_point(33.98, 35.62)');
select pg_temp.draft('U-DRV');
select pg_temp.result_as('U-DRV', 'select public.set_my_home_point(33.97, 35.62)');
select is(pg_temp.drafts('U-DRV'), 0::bigint, 'replacing it drops them too: the old point is removed');
select pg_temp.result_as('U-DRV', 'select public.set_my_home_point(33.98, 35.62)');
select pg_temp.result_as('U-ACC', 'select public.set_my_home_point(33.85, 35.55)');
insert into public.data_exports (id, user_id, status, requested_at, next_allowed_at)
values ('b2600000-0000-4000-8000-000000000001', pg_temp.uid('U-DRV'), 'requested', now(), now() - interval '1 second');
select is(svc.export_account('b2600000-0000-4000-8000-000000000001') -> 'data' -> 'home_point' ->> 'lat', '33.98',
  'the export holds the member''s home point');
insert into public.data_exports (id, user_id, status, requested_at, next_allowed_at)
values ('b2600000-0000-4000-8000-000000000002', pg_temp.uid('U-REQ'), 'requested', now(), now() - interval '1 second');
select is(svc.export_account('b2600000-0000-4000-8000-000000000002') -> 'data' -> 'home_point', 'null'::jsonb,
  'and none for a member without one');

-- Asking to delete the account removes it at once.
select is(pg_temp.run_as('U-ACC', 'select public.request_account_deletion()'), 'ok', 'the request goes through');
select is((select count(*) from private.home_points where user_id = pg_temp.uid('U-ACC')), 0::bigint,
  'and the home point is gone');
select is(pg_temp.drafts('U-ACC'), 0::bigint, 'with their unpublished quotes');
select is((select count(*) from private.home_points where user_id = pg_temp.uid('U-DRV')), 1::bigint,
  'nobody else''s');
-- A member with a scheduled deletion may still be finishing a trip, and passes the caller check: the table itself
-- takes no new point for them.
select throws_ok(
  format($q$insert into private.home_points (user_id, location)
    values (%L, 'SRID=4326;POINT(35.55 33.85)')$q$, pg_temp.uid('U-ACC')),
  'PT403', 'account_inactive', 'no home point is stored again once deletion is asked');

select * from finish();
rollback;
