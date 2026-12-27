-- B57 part 1, extra X1's car tables (design 02 §6.11.1, §6.11.2 with review-log X1-1 to X1-7; 08 §6.3, AZ-10):
-- public.vehicle_models and public.vehicles, their keys, checks and grants, vehicle_id on trips and series, and the
-- 12 months an archived car is kept (02 §10.1). Who reads which row is the generated matrix
-- (supabase/tests/rls/public.vehicles.test.sql). Fictitious rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(69);
set local search_path = "$user", public, extensions;

create function pg_temp.columns_of(p_table regclass) returns text[]
language sql stable as $$
  select array_agg(
    a.attname || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod)
      || case when a.attnotnull then ' not null' else '' end
      || coalesce(case when a.attgenerated = 's' then ' generated ' else ' default ' end
        || pg_catalog.pg_get_expr(d.adbin, d.adrelid), '')
    order by a.attnum)
  from pg_catalog.pg_attribute as a
  left join pg_catalog.pg_attrdef as d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped
$$;
create function pg_temp.fk_of(p_table regclass, p_column text) returns text
language sql stable as $$
  select c.confrelid::regclass::text || ' ' || c.confdeltype::text
  from pg_catalog.pg_constraint as c
  join pg_catalog.pg_attribute as a on a.attrelid = c.conrelid and a.attname = p_column
  where c.conrelid = p_table and c.contype = 'f' and c.conkey = array[a.attnum]
$$;
create function pg_temp.has_index(p_table text, p_like text) returns boolean
language sql stable as $$
  select exists (select 1 from pg_catalog.pg_indexes as i
    where i.schemaname = 'public' and i.tablename = p_table and i.indexdef like p_like)
$$;
-- The SQLSTATE of a statement, or 'ok'; it always rolls back.
create function pg_temp.state_of(p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
begin
  begin
    execute p_sql;
    raise exception using errcode = 'P0099', message = 'rollback';
  exception
    when sqlstate 'P0099' then return 'ok';
    when others then get stacked diagnostics v_state = returned_sqlstate; return v_state;
  end;
end;
$$;
create function pg_temp.model(p_set text) returns text
language sql volatile as $$
  select pg_temp.state_of(format('update public.vehicle_models set %s where slug = ''fixture-hatch''', p_set))
$$;
create function pg_temp.car(p_set text) returns text
language sql volatile as $$
  select pg_temp.state_of(format('update public.vehicles set %s where id = ''a5700000-0000-4000-8000-000000000001''', p_set))
$$;
-- How many of U-DRV's car V1 a persona reads.
create function pg_temp.sees_v1(p_code text) returns text
language plpgsql as $$
declare
  v text;
begin
  begin
    perform tests.authenticate_as(p_code);
    select count(id)::text into v from public.vehicles where id = 'a5700000-0000-4000-8000-000000000001';
  exception when others then
    v := sqlstate;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- 1. Enums (02 §4).
select enum_has_labels('public', 'vehicle_powertrain', array['ice', 'hev', 'phev', 'bev'], 'vehicle_powertrain');
select enum_has_labels('public', 'vehicle_category', array['small_city', 'compact', 'family_sedan', 'compact_suv',
  'pickup', 'large_suv', 'hybrid', 'electric'], 'vehicle_category');
select enum_has_labels('public', 'consumption_source', array['epa', 'ademe', 'category'], 'consumption_source');
select enum_has_labels('public', 'fuel_grade', array['ron95', 'ron98', 'diesel'], 'fuel_grade');

-- 2. The columns (02 §6.11.1, §6.11.2), without X3's five (declared consumption and the review).
select is(pg_temp.columns_of('public.vehicle_models'), array[
  'id bigint not null', 'slug text not null', 'make text not null', 'model text not null', 'variant text',
  'model_year_from smallint not null', 'model_year_to smallint not null', 'alias_of bigint',
  'powertrain vehicle_powertrain not null', 'fuel_grade fuel_grade', 'category vehicle_category not null',
  'is_category_default boolean not null default false', 'consumption_source consumption_source not null',
  'source_ref text', 'source_cycle text not null', 'source_value numeric(7,4)',
  'real_world_factor numeric(5,3) not null default 1.000', 'l_per_100km numeric(7,4)', 'kwh_per_100km numeric(7,4)',
  'co2_g_per_km smallint', 'dataset_version text not null', 'licence_note text not null',
  'active boolean not null default true'], 'vehicle_models has the columns of 02 §6.11.1');
select is((select a.attidentity::text from pg_catalog.pg_attribute as a
  where a.attrelid = 'public.vehicle_models'::regclass and a.attname = 'id'), 'd', 'vehicle_models.id is identity by default');
select is(pg_temp.columns_of('public.vehicles'), array[
  'id uuid not null default gen_random_uuid()', 'owner_id uuid not null', 'vehicle_model_id bigint not null',
  'model_year smallint not null', 'colour text not null', 'plate text not null',
  'plate_hint text not null generated private.plate_hint(plate)', 'seats_max smallint not null default 4',
  'is_default boolean not null default false', 'archived_at timestamp with time zone',
  'created_at timestamp with time zone not null default now()',
  'updated_at timestamp with time zone not null default now()',
  'review_status vehicle_review_status not null default ''not_required''::vehicle_review_status',
  'review_reasons text[] not null default ''{}''::text[]', 'reviewed_by uuid', 'reviewed_at timestamp with time zone'],
  'vehicles has the columns of 02 §6.11.2');

-- 3. Foreign keys.
select is(pg_temp.fk_of('public.vehicle_models', 'alias_of'), 'vehicle_models r', 'alias_of → vehicle_models, restrict');
select is(pg_temp.fk_of('public.vehicles', 'owner_id'), 'profiles c', 'a car goes with its owner');
select is(pg_temp.fk_of('public.vehicles', 'vehicle_model_id'), 'vehicle_models r', 'a model in use is kept');
select is(pg_temp.fk_of('public.trips', 'vehicle_id'), 'vehicles n', 'trips.vehicle_id → vehicles, set null');
select is(pg_temp.fk_of('public.trip_series', 'vehicle_id'), 'vehicles n', 'trip_series.vehicle_id → vehicles, set null');

-- 4. Indexes.
select ok(pg_temp.has_index('vehicle_models', '%USING gin (private.search_key(make, model) %gin_trgm_ops)%'), 'trigram index on make and model');
select ok(pg_temp.has_index('vehicle_models', '%(make, model, model_year_from)%'), 'index on make, model, first year');
select ok(pg_temp.has_index('vehicle_models', '%UNIQUE%(category) WHERE is_category_default%'), 'one default row a category');
select ok(pg_temp.has_index('vehicle_models', '%(alias_of)%'), 'index on alias_of');
select ok(pg_temp.has_index('vehicles', '%UNIQUE%(owner_id) WHERE (is_default AND (archived_at IS NULL))%'), 'one default car an owner');
select ok(pg_temp.has_index('vehicles', '%btree (owner_id)'), 'index on owner_id');
select ok(pg_temp.has_index('vehicles', '%btree (plate) WHERE (archived_at IS NULL)'), 'index on the plate of a live car');

-- 5. vehicle_models checks.
select is(pg_temp.model('model_year_from = 1999'), '23514', 'a first year before 2000 is refused');
select is(pg_temp.model('model_year_to = 2031'), '23514', 'a last year after 2030 is refused');
select is(pg_temp.model('model_year_from = 2025'), '23514', 'the years are in order');
select is(pg_temp.model($$make = ''$$), '23514', 'an empty make is refused');
select is(pg_temp.model($$variant = E'a\u0007b'$$), '23514', 'a variant with a control character is refused');
select is(pg_temp.model('fuel_grade = null'), '23514', 'a combustion car has a fuel grade');
select is(pg_temp.model($$powertrain = 'bev'$$), '23514', 'an electric car has no fuel grade and no litres');
select is(pg_temp.model($$powertrain = 'bev', fuel_grade = null, l_per_100km = null, kwh_per_100km = 22.5, co2_g_per_km = null$$),
  'ok', 'an electric row has kWh only');
select is(pg_temp.model('l_per_100km = null'), '23514', 'a combustion car has litres');
select is(pg_temp.model('kwh_per_100km = 10'), '23514', 'a combustion car has no kWh');
select is(pg_temp.model($$source_cycle = 'guess'$$), '23514', 'the source cycle is one of the four');
select is(pg_temp.state_of($$update public.vehicle_models set slug = 'fixture-hatch' where slug = 'fixture-retired'$$),
  '23505', 'a slug is unique');

-- 6. vehicles checks.
select is(pg_temp.car($$plate = 'X1'$$), 'ok', 'a letter and one digit');
select is(pg_temp.car($$plate = 'X123456'$$), 'ok', 'a letter and six digits');
select is(pg_temp.car($$plate = 'X1234567'$$), '23514', 'seven digits are refused');
select is(pg_temp.car($$plate = 'X 123'$$), '23514', 'the stored plate has no space (X1-1)');
select is(pg_temp.car($$plate = 'x123'$$), '23514', 'a lower-case letter is refused');
select is(pg_temp.car($$plate = '123'$$), '23514', 'a plate has a letter');
select is(pg_temp.car($$colour = 'pink'$$), '23514', 'the colour is one of the twelve');
select is(pg_temp.car('seats_max = 0'), '23514', 'no passenger seat is refused');
select is(pg_temp.car('seats_max = 5'), '23514', 'five passenger seats are refused');
select is((select plate_hint from public.vehicles where id = 'a5700000-0000-4000-8000-000000000001'), '•• 01',
  'the hint keeps the last two digits');
select is(pg_temp.car($$plate = 'X300003'$$), 'ok', 'two members may share a plate (a family car)');
select is(pg_temp.state_of($$update public.vehicles set archived_at = null, is_default = true
  where id = 'a5700000-0000-4000-8000-000000000002'$$), '23505', 'a second default car is refused');
select is(pg_temp.state_of($$update public.vehicles set is_default = true
  where id = 'a5700000-0000-4000-8000-000000000002'$$), 'ok', 'an archived car does not count');
select has_trigger('public', 'vehicles', 'vehicles_touch', 'updated_at is kept');
select ok(pg_temp.has_index('trips', '%(vehicle_id) WHERE (vehicle_id IS NOT NULL)'), 'a deleted car finds its trips by index');
select ok(pg_temp.has_index('trip_series', '%(vehicle_id) WHERE (vehicle_id IS NOT NULL)'), 'and its series');

-- 7. Grants (X1-2): no client role reads a plate, whole or masked.
select is((select array_agg(a.attname::text order by a.attnum) from pg_catalog.pg_attribute as a
  where a.attrelid = 'public.vehicles'::regclass and a.attnum > 0 and not a.attisdropped
    and has_column_privilege('authenticated', 'public.vehicles', a.attname, 'select')),
  array['id', 'owner_id', 'vehicle_model_id', 'model_year', 'colour'], 'authenticated reads these five columns only');
select ok(not has_any_column_privilege('anon', 'public.vehicles', 'select')
  and not has_any_column_privilege('anon', 'public.vehicle_models', 'select'), 'anon reads neither table');
select ok(has_table_privilege('authenticated', 'public.vehicle_models', 'select'), 'members read the model list');
select ok(has_column_privilege('authenticated', 'public.trips', 'vehicle_id', 'select'), 'trips.vehicle_id is granted');

-- 02 §12.2's V1 row also gives U-INV (a pending invite) and U-PAST (a completed seat) the car. The shared personas hold
-- neither link yet, so the matrix shows them reading nothing; with the links they read it.
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label,
  status, expires_at, passenger_request_id)
select 'a5700000-0000-4000-8000-0000000000e1', 'invite', t.id, p.user_id, t.driver_id, 'occurrence',
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'pending', t.departure_at - interval '15 minutes',
  'a3200000-0000-4000-8000-000000000001'
from public.trips as t, tests.personas as p
where t.id = 'a2800000-0000-4000-8000-000000000001' and p.code = 'U-INV';
select is(pg_temp.sees_v1('U-INV'), '1', 'a member with a pending invite reads the car');
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, p.user_id, t.driver_id, 'completed', 'Jounieh highway exit', t.departure_at, t.window_end_at, now(),
  t.edit_seq from public.trips as t, tests.personas as p
where t.id = 'a2800000-0000-4000-8000-000000000001' and p.code = 'U-PAST';
select is(pg_temp.sees_v1('U-PAST'), '1', 'a past passenger reads the car');

-- 8. A suspended owner's car goes dark; its owner still reads it (X1-2).
select is(pg_temp.sees_v1('U-ACC'), '1', 'a confirmed passenger reads the car');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = (select user_id from tests.personas where code = 'U-DRV');
select is(pg_temp.sees_v1('U-ACC'), '0', 'not while the driver is suspended');
select is(pg_temp.sees_v1('U-DRV'), '1', 'the suspended owner still reads their car');
update public.profile_private set account_status = 'active', suspended_until = null
where user_id = (select user_id from tests.personas where code = 'U-DRV');

-- 9. The member's export holds their cars, archived ones included (08 §20.10), and nobody else's.
select results_eq(
  $$select e.car ->> 'plate', e.car ->> 'model', e.car ->> 'colour'
    from jsonb_array_elements(private.export_data(
      (select user_id from tests.personas where code = 'U-DRV')) -> 'vehicles') as e (car) order by 1$$,
  $$values ('X100001', 'Hatch', 'grey'), ('X200002', 'Hatch', 'red')$$, 'the export holds both of the owner''s cars');
select is(private.export_data((select user_id from tests.personas where code = 'U-ACC')) -> 'vehicles', '[]'::jsonb,
  'a passenger''s export holds no car of the driver');

alter table public.trips disable trigger trips_status;
update public.trips set vehicle_id = 'a5700000-0000-4000-8000-000000000001' where id = 'a2800000-0000-4000-8000-000000000001';
select is((select array_agg(e.trip ->> 'vehicle_id') from jsonb_array_elements(private.export_data(
    (select user_id from tests.personas where code = 'U-DRV')) -> 'trips') as e (trip)
  where e.trip ->> 'trip_id' = 'a2800000-0000-4000-8000-000000000001'),
  array['a5700000-0000-4000-8000-000000000001'], 'the export says which car a trip used');

-- 10. A deleted car leaves its trips; an archived one is deleted 12 months on (02 §10.1).
update public.trips set vehicle_id = 'a5700000-0000-4000-8000-000000000002' where id = 'a2800000-0000-4000-8000-000000000001';
create function pg_temp.archived_at() returns timestamptz
language sql stable as $$ select archived_at from public.vehicles where id = 'a5700000-0000-4000-8000-000000000002' $$;
select is(private.job_retention_vehicles(pg_temp.archived_at() + interval '12 months' - interval '1 day'), 0,
  'an archived car is kept for 12 months');
select lives_ok($$select private.job_privacy_retention(pg_temp.archived_at() + interval '12 months 2 days')$$,
  'the nightly job runs');
select is((select array_agg(plate order by plate) from public.vehicles), array['X100001', 'X300003'],
  'the car archived 12 months ago is gone, the live ones stay');
select is((select vehicle_id from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), null,
  'its trip keeps no car');

-- 11. A trip that loses its driver after 12 months loses its car too (the car names the driver).
update public.trips set status = 'completed', completed_at = now(), vehicle_id = 'a5700000-0000-4000-8000-000000000001'
where id = 'a2800000-0000-4000-8000-000000000002';
select lives_ok($$select private.job_pseudonymise_history(now() + interval '13 months')$$, 'the history job runs');
select is((select concat_ws(' ', count(driver_id), count(vehicle_id)) from public.trips
  where id = 'a2800000-0000-4000-8000-000000000002'), '0 0', 'no driver and no car are left on the old trip');

-- A trip already without its driver still loses a car it holds.
update public.trips set vehicle_id = 'a5700000-0000-4000-8000-000000000001'
where id = 'a2800000-0000-4000-8000-000000000002';
select lives_ok($$select private.job_pseudonymise_history(now() + interval '13 months')$$, 'the history job runs again');
select is((select vehicle_id from public.trips where id = 'a2800000-0000-4000-8000-000000000002'), null,
  'the car alone makes a trip due');

-- 12. The twelve months are Beirut calendar months: across the clock change the same wall time, not the same instant.
insert into public.vehicles (id, owner_id, vehicle_model_id, model_year, colour, plate, archived_at)
select 'a5700000-0000-4000-8000-000000000009', p.user_id, m.id, 2020, 'white', 'X900009', '2026-03-28 09:30Z'
from tests.personas as p, public.vehicle_models as m where p.code = 'U-DRV' and m.slug = 'fixture-hatch';
select is(private.job_retention_vehicles('2027-03-28 12:00 Asia/Beirut'), 1,
  'archived half an hour before the Beirut cutoff, after the UTC one');

-- The export names a weekly ride's car.
update public.trip_series set vehicle_id = 'a5700000-0000-4000-8000-000000000001'
where id = 'a2900000-0000-4000-8000-000000000001';
select is((select e.series ->> 'vehicle_id' from jsonb_array_elements(private.export_data(
    (select user_id from tests.personas where code = 'U-DRV')) -> 'trip_series') as e (series)
  where e.series ->> 'vehicle_id' is not null), 'a5700000-0000-4000-8000-000000000001', 'the series keeps its car in the export');

select * from finish();
rollback;
