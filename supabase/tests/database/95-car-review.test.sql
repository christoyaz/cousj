-- B59, C13 (x3 §4.3, 06 §9.13): a car saved as a category default waits for a moderator, who approves it, lowers its
-- category or rejects it. Who may execute is the generated matrix; this file proves what the calls do. Fictitious rows
-- only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(28);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.default_of(p_category text) returns bigint
language sql stable as $$
  select m.id from public.vehicle_models as m where m.is_category_default and m.category::text = p_category
$$;
create function pg_temp.car(p_n int) returns uuid
language sql immutable as $$ select format('b5900000-0000-4000-8000-0000000000%s', lpad(p_n::text, 2, '0'))::uuid $$;
create function pg_temp.status(p_n int) returns text
language sql stable as $$ select v.review_status::text from public.vehicles as v where v.id = pg_temp.car(p_n) $$;

insert into public.vehicle_models (slug, make, model, model_year_from, model_year_to, powertrain, fuel_grade,
  category, consumption_source, source_cycle, l_per_100km, dataset_version, licence_note)
values ('review-hatch', 'Testmake', 'Hatch', 2015, 2024, 'ice', 'ron95', 'small_city', 'category', 'category', 6,
  'fixture', 'Fictitious test row.');
update public.app_settings set value = 'true' where key = 'features.vehicles';

create function pg_temp.add_car(p_n int, p_owner text, p_model bigint) returns void
language sql as $$
  insert into public.vehicles (id, owner_id, vehicle_model_id, model_year, colour, plate)
  values (pg_temp.car(p_n), pg_temp.uid(p_owner), p_model, 2020, 'white', 'X' || (100 + p_n))
$$;
select pg_temp.add_car(1, 'U-DRV', pg_temp.default_of('large_suv')) \gset
select pg_temp.add_car(2, 'U-REQ', (select id from public.vehicle_models where slug = 'review-hatch')) \gset
select pg_temp.add_car(3, 'U-ACC', pg_temp.default_of('compact')) \gset
select pg_temp.add_car(4, 'MOD', pg_temp.default_of('compact')) \gset

select is(pg_temp.status(1) || ' ' || pg_temp.status(2), 'pending not_required',
  'a category default waits for review; another model does not');

-- One decision as a persona: the new status, or the error's message.
create function pg_temp.decide(p_as text, p_n int, p_decision text, p_category text default null,
  p_model bigint default null, p_reason text default 'Checked against the list', p_year integer default null) returns text
language plpgsql as $$
declare
  v jsonb;
  v_car constant uuid := pg_temp.car(p_n);
  v_year constant integer := coalesce(p_year, (select model_year from public.vehicles where id = pg_temp.car(p_n)));
  v_model bigint := coalesce(p_model, (select vehicle_model_id from public.vehicles where id = pg_temp.car(p_n)));
begin
  begin
    perform tests.authenticate_as(p_as);
    v := public.admin_decide_vehicle_review(v_car, v_model, v_year, p_decision, p_reason, p_category);
  exception when others then
    reset role;
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    return sqlerrm;
  end;
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v ->> 'review_status';
end;
$$;
create function pg_temp.listed(p_as text) returns text
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_as);
  v := public.admin_list_vehicle_reviews();
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return (select coalesce(string_agg(right(x ->> 'vehicle_id', 2), ',' order by x ->> 'vehicle_id'), '')
          || case when v::text like '%plate%' or v::text like '%X10%' then ' PLATE' else '' end
          from jsonb_array_elements(v) as x);
end;
$$;

select is(pg_temp.listed('MOD'), '01,03', 'the list: pending cars, not the caller''s own, no plate');
select is(pg_temp.decide('MOD', 4, 'approve'), 'self_action_forbidden', 'never their own car');
select is(pg_temp.decide('MOD', 1, 'approve', null, pg_temp.default_of('compact')), 'version_conflict',
  'a car changed since it was read is not decided');
select is(pg_temp.decide('MOD', 1, 'approve', null, null, 'Checked against the list', 2019), 'version_conflict',
  'nor one whose year changed');
select is(pg_temp.decide('MOD', 2, 'approve'), 'invalid_state', 'only a pending car');
select is(pg_temp.decide('MOD', 1, 'approve', null, null, 'short'), 'reason_required', 'a reason');
select is(pg_temp.decide('MOD', 1, 'downgrade'), 'invalid_input', 'a downgrade names its category');
select is(pg_temp.decide('MOD', 3, 'downgrade', 'large_suv'), 'invalid_input', 'never a higher category');
select is(pg_temp.decide('MOD', 1, 'downgrade', 'small_city'), 'downgraded', 'lowered');
select is((select vehicle_model_id from public.vehicles where id = pg_temp.car(1)), pg_temp.default_of('small_city'),
  'the car now carries the smaller category, and stays decided');
select is(pg_temp.decide('ADM', 3, 'reject'), 'rejected', 'rejected');
select is(pg_temp.listed('ADM'), '04', 'decided cars leave the list');
select is((select count(*)::int from private.audit_log
  where action = 'vehicle_review.decide' and entity_id in (pg_temp.car(1)::text, pg_temp.car(3)::text)), 2,
  'each decision audited');
select is((select count(*)::int from public.notifications
  where type = 'vehicle.review_decided' and user_id = pg_temp.uid('U-ACC')), 1, 'the driver is told');

update public.vehicles set vehicle_model_id = vehicle_model_id where id = pg_temp.car(3);
select is(pg_temp.status(3), 'rejected', 'an unchanged re-save keeps the decision');
update public.vehicles set plate = 'X999', model_year = 2019 where id = pg_temp.car(3);
select is(pg_temp.status(3), 'rejected', 'a new plate or year does not lift a rejection');
select is(pg_temp.decide('ADM', 4, 'approve'), 'approved', 'approved');
update public.vehicles set plate = 'X998' where id = pg_temp.car(4);
select is(pg_temp.status(4), 'pending', 'a new plate on an approved car waits again');
select ok(pg_get_functiondef('public.admin_decide_vehicle_review(uuid,bigint,integer,text,text,text)'::regprocedure)
  !~ 'profile_private', 'no member row before the user lock: a deletion takes them the other way round');
update public.vehicles set vehicle_model_id = pg_temp.default_of('family_sedan') where id = pg_temp.car(3);
select is(pg_temp.status(3), 'pending', 'another category default waits again');
select is((select reviewed_by from public.vehicles where id = pg_temp.car(3)), null, 'the old decision is cleared');
update public.vehicles set vehicle_model_id = (select id from public.vehicle_models where slug = 'review-hatch')
  where id = pg_temp.car(3);
select is(pg_temp.status(3), 'not_required', 'a real model needs no review');

select ok(private.export_data(pg_temp.uid('U-DRV')) -> 'vehicles' -> 0 ?& array['review_status', 'review_reasons', 'reviewed_at']
  and not private.export_data(pg_temp.uid('U-DRV')) -> 'vehicles' -> 0 ? 'reviewed_by', 'the export carries the review, not who decided');
select pg_temp.add_car(5, 'ADM', pg_temp.default_of('compact')) \gset
select is(pg_temp.listed('MOD'), '', 'a moderator''s list leaves out another staff member''s car');
select is(pg_temp.decide('MOD', 5, 'approve'), 'forbidden', 'a staff member''s car is an admin''s (06 R-11)');
select is(pg_temp.decide('ADM', 4, 'approve'), 'approved', 'an admin decides a moderator''s car');
update public.app_settings set value = 'false' where key = 'features.vehicles';
select is(pg_temp.decide('MOD', 4, 'approve'), 'invalid_input', 'off with the cars');

select * from finish();
rollback;
