-- B69 part 2, the price rules of extra X3 (design 02 §6.11.6; 04 §7.1, §7.7.4): pricing_settings with its CHECKs, its
-- append-only trigger and version 1, and the private bucket fuel-snapshots (01 §11). Who reads which column is the
-- generated matrix (supabase/tests/rls/public.pricing_settings). Everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(142);
set local search_path = "$user", public, extensions;

-- Runs one statement as the owner in a subtransaction that is always rolled back: 'ok', else the name of the
-- constraint that refused it, else the SQLSTATE.
create function pg_temp.state(p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
  v_constraint text;
begin
  begin
    execute p_sql;
    raise exception using errcode = 'P0U01', message = 'undo';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_constraint = constraint_name;
  end;
  return case when v_state = 'P0U01' then 'ok' else coalesce(nullif(v_constraint, ''), v_state) end;
end;
$$;

-- One new version: the three columns without a default, with p_over on top (a JSON null clears a column).
create function pg_temp.ins(p_over jsonb) returns text
language plpgsql as $$
declare
  v_row jsonb := '{"full_cost_usd_per_km": 0.5, "full_cost_source": "A test table.", "reason": "A test version."}'::jsonb
    || p_over;
  v_cols text;
begin
  select string_agg(quote_ident(k), ', ') into v_cols from jsonb_object_keys(v_row) as k;
  return pg_temp.state(format(
    'insert into public.pricing_settings (%1$s) select %1$s from jsonb_populate_record(null::public.pricing_settings, %2$L)',
    v_cols, v_row));
end;
$$;

-- 1. Version 1 (04 §7.1, §7.7.4): every value the design gives
select results_eq(
  $$select version, driver_weight, min_seat_minor, rounding_step_minor, peak_factor, rw_factor_epa, rw_factor_wltp,
      rw_factor_nedc, review_default_l_per_100km, full_cost_usd_per_km, counterfactual_l_per_100km, co2_kg_per_l_petrol,
      co2_kg_per_l_diesel from public.pricing_settings$$,
  $$values (1, 0.50, 100::bigint, 5::bigint, 1.140, 1.000, 1.200, 1.400, 7.7000, 0.4616, 8.0000, 2.348, 2.689)$$,
  'version 1 is the only version, with the numbers of 04 §7.7.4');
select results_eq(
  $$select fuel_grade_default::text, electricity_tier_default::text, frozen_fuel_price_id, created_by
    from public.pricing_settings$$,
  $$values ('ron95', 'urban_below_700m', null::bigint, null::uuid)$$,
  'version 1: 95 octane, the tariff below 700 m, no frozen price, no author');
select is((select peak_windows from public.pricing_settings),
  '[{"days": [1, 2, 3, 4, 5], "start": "06:30", "end": "09:30"},
    {"days": [1, 2, 3, 4, 5], "start": "15:30", "end": "19:00"}]'::jsonb,
  'version 1: Monday to Friday, 06:30 to 09:30 and 15:30 to 19:00');
select is((select extensions.st_astext(peak_region) from public.pricing_settings),
  'POLYGON((35.44 33.75,35.75 33.75,35.75 34.07,35.44 34.07,35.44 33.75))',
  'version 1: rush hour is the region of 04 §7.1, lng 35.44 to 35.75 and lat 33.75 to 34.07');
select set_eq(
  $$select c.code from public.campuses as c, public.pricing_settings as s
    where extensions.st_intersects(c.location, s.peak_region) and c.code in ('CST', 'CLN', 'CLS', 'CZB')$$,
  array['CST'], 'the region holds CST and none of the regional campuses (04 §7.1)');
select is((select full_cost_source from public.pricing_settings),
  'BOFiP BOI-BAREME-000001, 3 CV, 5,001–20,000 km band at 12,000 km a year = 0.4048 €/km × ECB 1.1403 (25 Sep 2026)',
  'version 1: the source of the full cost');
select ok((select effective_from <= now() and effective_from = created_at from public.pricing_settings),
  'version 1 is in force from the moment it is written');
select ok((select reason !~* '0\.46|bar[eè]me|ceiling|full cost' from public.pricing_settings),
  'the seeded reason says nothing of the hidden cap (APP-CONCEPT §2)');

-- 2. The defaults of a new version are the design's, except the region: null, everywhere (02 §6.11.6). Its number is not
-- always 2: an identity value taken by a rolled-back insert is not given again.
insert into public.pricing_settings (full_cost_usd_per_km, full_cost_source, created_by, reason)
values (0.5, 'A test table.', (select user_id from tests.personas where code = 'U-NEW'), 'A test version.');
select is(
  (select to_jsonb(b) - array['version', 'effective_from', 'peak_region', 'full_cost_usd_per_km', 'full_cost_source',
     'created_by', 'reason', 'created_at'] from public.pricing_settings as b where b.version > 1),
  (select to_jsonb(a) - array['version', 'effective_from', 'peak_region', 'full_cost_usd_per_km', 'full_cost_source',
     'created_by', 'reason', 'created_at'] from public.pricing_settings as a where a.version = 1),
  'a new version takes the same defaults');
select is((select peak_region::text from public.pricing_settings where version > 1), null, 'and no region');

-- 3. The CHECKs: each bound, and the constraint that refuses the value beyond it
select is(pg_temp.ins(x.over::jsonb), x.want, 'insert ' || x.over || ': ' || x.want)
from (values
  ('{}', 'ok'),
  ('{"driver_weight": 0}', 'ok'), ('{"driver_weight": 1}', 'ok'),
  ('{"driver_weight": -0.01}', 'pricing_settings_driver_weight_chk'),
  ('{"driver_weight": 1.01}', 'pricing_settings_driver_weight_chk'),
  ('{"min_seat_minor": 0}', 'ok'), ('{"min_seat_minor": -1}', 'pricing_settings_min_seat_minor_chk'),
  ('{"rounding_step_minor": 1}', 'ok'), ('{"rounding_step_minor": 10}', 'ok'),
  ('{"rounding_step_minor": 0}', 'pricing_settings_rounding_step_minor_chk'),
  ('{"rounding_step_minor": 25}', 'pricing_settings_rounding_step_minor_chk'),
  ('{"peak_factor": 1}', 'ok'), ('{"peak_factor": 2}', 'ok'),
  ('{"peak_factor": 0.999}', 'pricing_settings_peak_factor_chk'),
  ('{"peak_factor": 2.001}', 'pricing_settings_peak_factor_chk'),
  ('{"rw_factor_epa": 1, "rw_factor_wltp": 1, "rw_factor_nedc": 1}', 'ok'),
  ('{"rw_factor_epa": 3, "rw_factor_wltp": 3, "rw_factor_nedc": 3}', 'ok'),
  ('{"rw_factor_epa": 0.999}', 'pricing_settings_rw_factor_epa_chk'),
  ('{"rw_factor_epa": 3.001}', 'pricing_settings_rw_factor_epa_chk'),
  ('{"rw_factor_wltp": 0.999}', 'pricing_settings_rw_factor_wltp_chk'),
  ('{"rw_factor_wltp": 3.001}', 'pricing_settings_rw_factor_wltp_chk'),
  ('{"rw_factor_nedc": 0.999}', 'pricing_settings_rw_factor_nedc_chk'),
  ('{"rw_factor_nedc": 3.001}', 'pricing_settings_rw_factor_nedc_chk'),
  ('{"review_default_l_per_100km": 0}', 'pricing_settings_review_default_chk'),
  ('{"review_default_l_per_100km": "NaN"}', 'pricing_settings_review_default_chk'),
  ('{"full_cost_usd_per_km": 0}', 'pricing_settings_full_cost_chk'),
  ('{"full_cost_usd_per_km": "NaN"}', 'pricing_settings_full_cost_chk'),
  ('{"counterfactual_l_per_100km": 0}', 'pricing_settings_counterfactual_chk'),
  ('{"counterfactual_l_per_100km": "NaN"}', 'pricing_settings_counterfactual_chk'),
  ('{"co2_kg_per_l_petrol": 0}', 'pricing_settings_co2_petrol_chk'),
  ('{"co2_kg_per_l_petrol": "NaN"}', 'pricing_settings_co2_petrol_chk'),
  ('{"co2_kg_per_l_diesel": 0}', 'pricing_settings_co2_diesel_chk'),
  ('{"co2_kg_per_l_diesel": "NaN"}', 'pricing_settings_co2_diesel_chk'),
  ('{"full_cost_source": ""}', 'pricing_settings_full_cost_source_chk'),
  ('{"reason": ""}', 'pricing_settings_reason_chk'),
  ('{"reason": "a\tb"}', 'pricing_settings_reason_chk'),
  ('{"peak_windows": {}}', 'pricing_settings_peak_windows_chk'),
  ('{"peak_windows": []}', 'ok'),
  ('{"peak_region": "POINT(35.5 33.9)"}', '22023'),
  ('{"frozen_fuel_price_id": -1}', 'pricing_settings_frozen_fuel_price_id_fkey'),
  ('{"peak_region": "POLYGON EMPTY"}', 'pricing_settings_peak_region_chk'),
  ('{"peak_region": "POLYGON((35.4 33.8, 35.6 34.0, 35.6 33.8, 35.4 34.0, 35.4 33.8))"}', 'pricing_settings_peak_region_chk'),
  ('{"peak_region": "POLYGON((35.4 33.8, 35.5 33.9, 35.6 34.0, 35.4 33.8))"}', 'pricing_settings_peak_region_chk'),
  ('{"peak_region": "POLYGON((NaN NaN, 35.6 33.8, 35.6 34.0, NaN NaN))"}', 'pricing_settings_peak_region_chk'),
  ('{"peak_region": "POLYGON((33.75 35.44, 33.75 35.75, 34.07 35.75, 34.07 35.44, 33.75 35.44))"}', 'pricing_settings_peak_region_chk'),
  ('{"peak_region": "POLYGON((35.44 33.75, 35.75 33.75, 35.75 34.07, 35.44 34.07, 35.44 33.75))"}', 'ok'),
  ('{"peak_region": "POLYGON((35.47 33.87, 35.55 33.87, 35.51 33.91, 35.47 33.87))"}', 'ok'),
  ('{"full_cost_usd_per_km": null}', '23502'), ('{"full_cost_source": null}', '23502'), ('{"reason": null}', '23502')
) as x (over, want);
select is(pg_temp.ins(jsonb_build_object(c, repeat('r', 500))), 'ok', c || ': 500 characters')
from unnest(array['reason', 'full_cost_source']) as c;
select is(pg_temp.ins(jsonb_build_object(c, repeat('r', 501))), 'pricing_settings_' || c || '_chk', c || ': 501 characters')
from unnest(array['reason', 'full_cost_source']) as c;

-- 4. The rush-hour windows (06 §9.12: at most 6, start before end, no overlap in a day); a wrong shape is false,
-- never an error
select is(private.peak_windows_ok(x.w::jsonb), x.want, 'peak_windows_ok ' || x.w)
from (values
  ('[{"days": [1], "start": "06:30", "end": "09:30"}, {"days": [1], "start": "09:30", "end": "10:00"}]', true),
  ('[{"days": [1], "start": "06:30", "end": "09:30"}, {"days": [2], "start": "07:00", "end": "10:00"}]', true),
  ('[{"days": [1, 2], "start": "06:30", "end": "09:30"}, {"days": [2], "start": "09:29", "end": "10:00"}]', false),
  ('[{"days": [1, 1], "start": "06:30", "end": "09:30"}]', false),
  ('[{"days": [0], "start": "06:30", "end": "09:30"}]', false),
  ('[{"days": [8], "start": "06:30", "end": "09:30"}]', false),
  ('[{"days": [], "start": "06:30", "end": "09:30"}]', false),
  ('[{"days": 1, "start": "06:30", "end": "09:30"}]', false),
  ('[{"days": ["1"], "start": "06:30", "end": "09:30"}]', false),
  ('[{"days": [1], "start": "09:30", "end": "09:30"}]', false),
  ('[{"days": [1], "start": "9:30", "end": "19:00"}]', false),
  ('[{"days": [1], "start": "06:30", "end": "24:00"}]', false),
  ('[{"days": [1], "start": 630, "end": "09:30"}]', false),
  ('[{"days": [1], "start": "06:30"}]', false),
  ('[{"days": [1], "start": "06:30", "end": "09:30", "factor": 2}]', false),
  ('[1]', false), ('[null]', false), ('"x"', false), ('null', false)
) as x (w, want);
select is(private.peak_windows_ok((select jsonb_agg(jsonb_build_object('days', '[1]'::jsonb, 'start', '0' || i || ':00',
    'end', '0' || i || ':30')) from generate_series(1, n) as i)), n <= 6, n || ' windows')
from unnest(array[6, 7]) as n;
select ok(private.peak_windows_ok('[{"days": [1], "start": "09:30", "end": "10:00"},
    {"days": [1], "start": "06:30", "end": "09:30"}]'), 'two windows that touch, the later one listed first, are accepted');

-- 5. Append-only (02 DM-12): the owner itself changes no column of a written version. The columns are read from the
-- catalogue, so one added later is covered too; a type with no other value here raises, which also fails the test.
-- p_with goes in the same UPDATE: the one change that is allowed must not carry another.
create function pg_temp.changeable(p_with text) returns table (column_name text, state text)
language sql as $$
  select a.attname::text, pg_temp.state(format('update public.pricing_settings set %s%I = %s where version > 1', p_with,
    a.attname, case
      when a.attidentity <> '' then 'default'
      when y.typtype = 'e' then format('(select max(e) from unnest(enum_range(null::%s)) as e where e <> %I)',
        format_type(a.atttypid, null), a.attname)
      when y.typname in ('int4', 'int8', 'numeric') then format('coalesce(%I, 0) + 1', a.attname)
      when y.typname = 'timestamptz' then format('%I + interval ''1 second''', a.attname)
      when y.typname = 'text' then format('%I || ''x''', a.attname)
      when y.typname = 'jsonb' then '''[]'''
      when y.typname = 'geography' then '''POLYGON((35 33, 36 33, 36 34, 35 33))'''
      else 'no_test_value_for_this_type'
    end))
  from pg_attribute as a join pg_type as y on y.oid = a.atttypid
  where a.attrelid = 'public.pricing_settings'::regclass and a.attnum > 0 and not a.attisdropped
    and a.attname <> 'created_by'
$$;
select is(c.state, 'PT403', c.column_name || ' cannot change') from pg_temp.changeable('') as c;
select is(c.state, 'PT403', c.column_name || ' cannot change while created_by is cleared')
from pg_temp.changeable('created_by = null, ') as c;
select is((select count(*) from pg_temp.changeable('')), 22::bigint, 'the loop saw the 22 other columns of 02 §6.11.6');
select is(pg_temp.state(x.q), 'PT403', x.q)
from (values
  ('update public.pricing_settings set created_by = (select user_id from tests.personas where code = ''ADM'') where version > 1'),
  ('update public.pricing_settings set created_by = (select user_id from tests.personas where code = ''ADM'') where version = 1'),
  ('update public.pricing_settings set created_by = null where version = 1'),
  ('delete from public.pricing_settings'),
  ('truncate public.pricing_settings cascade')
) as x (q);
set local cousj.retention_job = 'on';
select is(pg_temp.state('delete from public.pricing_settings'), 'PT403', 'nor may a retention job delete one (02 §10)');
reset cousj.retention_job;

-- The version numbers: no API role reads, draws or sets the identity's sequence
select is(
  (select count(*)::int from unnest(array['anon', 'authenticated', 'service_role']) as r (role_name),
     unnest(array['usage', 'select', 'update']) as p (priv)
   where has_sequence_privilege(r.role_name, 'public.pricing_settings_version_seq', p.priv)),
  0, 'no API role has a privilege on pricing_settings_version_seq');

-- 6. Deleting the admin who wrote a version leaves the version, without their id
select lives_ok($$delete from public.profiles where id = (select user_id from tests.personas where code = 'U-NEW')$$,
  'the author''s profile can be deleted');
select results_eq($$select created_by, reason from public.pricing_settings where version > 1$$,
  $$values (null::uuid, 'A test version.')$$, 'the version stays, with created_by null');

-- 7. The bucket of the fetched price pages (01 §11): private, 2 MB, html and xls; no client policy (02 §7.3)
select is(
  (select jsonb_build_object('public', b.public, 'size', b.file_size_limit, 'mime', b.allowed_mime_types)
   from storage.buckets as b where b.id = 'fuel-snapshots'),
  '{"public": false, "size": 2097152, "mime": ["text/html", "application/vnd.ms-excel"]}'::jsonb,
  'fuel-snapshots is private, 2 MB a file, html and xls only');
select is(
  (select count(*)::int from pg_policies as p
   where p.schemaname = 'storage' and p.tablename = 'objects'
     and p.roles && array['public', 'anon', 'authenticated']::name[]),
  0, 'no member or anonymous policy on storage.objects');

select * from finish();
rollback;
