-- B45 part 2c (06 §9.9, §9.10, §11): the rest of the registry's database side.
--   admin_settings_history(p_key): an admin reads the saved versions of one key (from the settings.update audit rows),
--   newest first, 100 at most; each row {version, old, new, reason, at}, never who saved it. A value the audit log
--   withheld stays "withheld". The seed value (version 1) has no row: it was never saved through the console.
--   Shape rules (private.check_setting_rules) for the four object keys that part 1 made read-only, then editable again:
--   eta.tod_factors (06 §9.10, 04 §3.4), notify.quiet_hours, trip.local_time_window, trip.pin_distance_km.
--   The production-only refusals of 06 §9.10: auth.provider = keycloak, profile = demo and an empty support.contact_email
--   are refused when the deployment's app.env is 'production' (invalid_input, rule non_production_only; app.env is the
--   database setting deploy.sh writes, 01 §8; an unset one counts as not production).
-- Forward-only. The audit catalogue is not touched.

-- "HH:MM" (or "24:00" when p_allow_24) in seconds, or null.
create function private.hhmm_seconds(p_value jsonb, p_allow_24 boolean default false) returns integer
language sql immutable set search_path = ''
as $$
  select case
    when jsonb_typeof(p_value) <> 'string' then null
    when (p_value #>> '{}') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      then left(p_value #>> '{}', 2)::integer * 3600 + right(p_value #>> '{}', 2)::integer * 60
    when p_allow_24 and (p_value #>> '{}') = '24:00' then 86400
  end
$$;
revoke all on function private.hhmm_seconds(jsonb, boolean) from public, anon, authenticated, service_role;

-- 06 §9.10: {windows: [{days: [1-7], start, end, factor 1.00-3.00}] (at most 24), otherwise 1.00-3.00}: start before end,
-- "24:00" allowed as an end, two decimals, no two windows sharing a day and an hour. Same bounds the reader
-- (private.tod_factor) enforces on every call, so a table saved here is a table it can read.
create function private.check_eta_tod_factors(p_key text, p_value jsonb) returns void
language plpgsql stable set search_path = ''
as $$
declare
  v_window jsonb;
  v_day jsonb;
  v_days integer;
begin
  if jsonb_typeof(p_value) <> 'object' or (select count(*) from jsonb_object_keys(p_value)) <> 2
     or not (p_value ?& array['windows', 'otherwise']) or jsonb_typeof(p_value -> 'windows') <> 'array' then
    perform private.invalid_input(p_key, 'shape');
  end if;
  if private.eta_factor_hundredths(p_value -> 'otherwise') is null then
    perform private.invalid_input(p_key, 'factor');
  end if;
  if jsonb_array_length(p_value -> 'windows') > 24 then
    perform private.invalid_input(p_key, 'max_windows');
  end if;
  for v_window in select w from jsonb_array_elements(p_value -> 'windows') as w loop
    if jsonb_typeof(v_window) <> 'object' or (select count(*) from jsonb_object_keys(v_window)) <> 4
       or not (v_window ?& array['days', 'start', 'end', 'factor']) or jsonb_typeof(v_window -> 'days') <> 'array' then
      perform private.invalid_input(p_key, 'shape');
    end if;
    v_days := jsonb_array_length(v_window -> 'days');
    if v_days not between 1 and 7 then
      perform private.invalid_input(p_key, 'days');
    end if;
    for v_day in select d from jsonb_array_elements(v_window -> 'days') as d loop
      if private.json_double(v_day, 1, 7) is null or private.json_double(v_day, 1, 7) <> trunc(private.json_double(v_day, 1, 7)) then
        perform private.invalid_input(p_key, 'days');
      end if;
    end loop;
    if (select count(distinct private.json_double(d, 1, 7)) from jsonb_array_elements(v_window -> 'days') as d) <> v_days then
      perform private.invalid_input(p_key, 'days');
    end if;
    if private.hhmm_seconds(v_window -> 'start') is null or private.hhmm_seconds(v_window -> 'end', true) is null then
      perform private.invalid_input(p_key, 'time');
    end if;
    if private.hhmm_seconds(v_window -> 'start') >= private.hhmm_seconds(v_window -> 'end', true) then
      perform private.invalid_input(p_key, 'start_before_end');
    end if;
    if private.eta_factor_hundredths(v_window -> 'factor') is null then
      perform private.invalid_input(p_key, 'factor');
    end if;
  end loop;
  if exists (
    select 1
    from jsonb_array_elements(p_value -> 'windows') with ordinality as a (w, i),
         jsonb_array_elements(p_value -> 'windows') with ordinality as b (w, j)
    where a.i < b.j
      and private.hhmm_seconds(a.w -> 'start') < private.hhmm_seconds(b.w -> 'end', true)
      and private.hhmm_seconds(b.w -> 'start') < private.hhmm_seconds(a.w -> 'end', true)
      and exists (
        select 1 from jsonb_array_elements(a.w -> 'days') as da, jsonb_array_elements(b.w -> 'days') as db
        where private.json_double(da, 1, 7) = private.json_double(db, 1, 7))) then
    perform private.invalid_input(p_key, 'overlap');
  end if;
end;
$$;
revoke all on function private.check_eta_tod_factors(text, jsonb) from public, anon, authenticated, service_role;

-- The per-key rules `value_schema` cannot say (run after private.validate_setting), now with the shape rules of the
-- four object keys and the production-only refusals. Stable, not immutable: it reads the deployment's app.env.
create or replace function private.check_setting_rules(p_key text, p_value jsonb) returns void
language plpgsql stable set search_path = ''
as $$
declare
  v_text constant text := p_value #>> '{}';
  v_prod constant boolean := lower(btrim(coalesce(pg_catalog.current_setting('app.env', true), ''))) = 'production';
  v_start integer;
  v_end integer;
  v_min numeric;
  v_max numeric;
begin
  if p_key = 'support.contact_email' then
    if v_text <> '' and not (char_length(v_text) <= 254 and v_text ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$') then
      perform private.invalid_input(p_key, 'email');
    end if;
    if v_text = '' and v_prod then -- 06 §9.10: empty only outside production
      perform private.invalid_input(p_key, 'non_production_only');
    end if;
  elsif p_key = 'auth.provider' then
    if v_text = 'keycloak' and v_prod then
      perform private.invalid_input(p_key, 'non_production_only');
    end if;
  elsif p_key = 'profile' then
    if v_text = 'demo' and v_prod then
      perform private.invalid_input(p_key, 'non_production_only');
    end if;
  elsif p_key = 'app.environment_label' then
    if v_text <> '' and not private.is_clean_text(v_text, 60) then
      perform private.invalid_input(p_key, 'max_length');
    end if;
  elsif p_key = 'app.min_version' then
    if jsonb_typeof(p_value) <> 'object'
       or exists (select 1 from jsonb_object_keys(p_value) as k where k not in ('android', 'ios'))
       or not (p_value ?& array['android', 'ios'])
       or exists (
         select 1 from jsonb_each(p_value) as e
         where jsonb_typeof(e.value) <> 'string' or (e.value #>> '{}') !~ '^[0-9]{1,3}[.][0-9]{1,3}[.][0-9]{1,4}$') then
      perform private.invalid_input(p_key, 'semver');
    end if;
  elsif p_key = 'route.osrm_dataset_version' then
    if v_text !~ '^[A-Za-z0-9._:-]{1,64}$' then
      perform private.invalid_input(p_key, 'format');
    end if;
  elsif p_key = 'moderation.denylist' then
    if jsonb_array_length(p_value) > 500 or exists (select 1 from jsonb_array_elements_text(p_value) as t where char_length(t) > 100) then
      perform private.invalid_input(p_key, 'max_length');
    end if;
  elsif p_key in ('map.tiles_url', 'map.glyphs_url', 'map.sprite_url') then
    if v_text <> '' and not (char_length(v_text) <= 2048 and v_text ~ '^https://[^[:space:]]+$') then
      perform private.invalid_input(p_key, 'https');
    end if;
  elsif p_key = 'eta.tod_factors' then
    perform private.check_eta_tod_factors(p_key, p_value);
  elsif p_key = 'trip.local_time_window' then
    -- {start, end}: "HH:MM" Beirut times, start before end, inside 05:00-22:59: the series CHECKs, the passenger-pin CHECK
    -- and create_pin hard-wire that window (and the app's own constant), so the setting may only narrow it (03 DL-6).
    if jsonb_typeof(p_value) <> 'object' or (select count(*) from jsonb_object_keys(p_value)) <> 2
       or not (p_value ?& array['start', 'end']) then
      perform private.invalid_input(p_key, 'shape');
    end if;
    v_start := private.hhmm_seconds(p_value -> 'start');
    v_end := private.hhmm_seconds(p_value -> 'end');
    if v_start is null or v_end is null then
      perform private.invalid_input(p_key, 'time');
    elsif v_start >= v_end then
      perform private.invalid_input(p_key, 'start_before_end');
    elsif v_start < 5 * 3600 or v_end > 22 * 3600 + 59 * 60 then
      perform private.invalid_input(p_key, 'within_0500_2259');
    end if;
  elsif p_key = 'notify.quiet_hours' then
    -- {start, end, low_priority_only: true}: "HH:MM" Beirut times, an end before the start wraps midnight; equal times would
    -- be no quiet period at all, so they are refused.
    if jsonb_typeof(p_value) <> 'object' or (select count(*) from jsonb_object_keys(p_value)) <> 3
       or not (p_value ?& array['start', 'end', 'low_priority_only'])
       or jsonb_typeof(p_value -> 'low_priority_only') <> 'boolean' then
      perform private.invalid_input(p_key, 'shape');
    end if;
    if (p_value -> 'low_priority_only') <> 'true'::jsonb then
      -- no reader honours false yet (private.emit delays only priority = 'low'): refused, not silently ignored
      perform private.invalid_input(p_key, 'low_priority_only_true');
    end if;
    v_start := private.hhmm_seconds(p_value -> 'start');
    v_end := private.hhmm_seconds(p_value -> 'end');
    if v_start is null or v_end is null then
      perform private.invalid_input(p_key, 'time');
    elsif v_start = v_end then
      perform private.invalid_input(p_key, 'start_differs_from_end');
    end if;
  elsif p_key = 'trip.pin_distance_km' then
    -- {min, max}: kilometres from the campus point, 1 <= min < max <= 100 as the design has it (03 §1.6, 04 E11), two decimals at most.
    if jsonb_typeof(p_value) <> 'object' or (select count(*) from jsonb_object_keys(p_value)) <> 2
       or not (p_value ?& array['min', 'max'])
       or jsonb_typeof(p_value -> 'min') <> 'number' or jsonb_typeof(p_value -> 'max') <> 'number' then
      perform private.invalid_input(p_key, 'shape');
    end if;
    v_min := (p_value ->> 'min')::numeric;
    v_max := (p_value ->> 'max')::numeric;
    if v_min < 1 or v_max > 100 or v_min >= v_max or v_min <> round(v_min, 2) or v_max <> round(v_max, 2) then
      perform private.invalid_input(p_key, 'range');
    end if;
  end if;
end;
$$;
revoke all on function private.check_setting_rules(text, jsonb) from public, anon, authenticated, service_role;

-- The four keys are editable again: their rules now exist. The version is not moved.
update public.app_settings
set editable = true
where key in ('eta.tod_factors', 'notify.quiet_hours', 'trip.local_time_window', 'trip.pin_distance_km');

-- 06 §10: the versions of one key, newest first. Admin with MFA; not audited (a read of config, like admin_list_settings).
create or replace function public.admin_settings_history(p_key text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_staff('admin');
  if p_key is null or not exists (select 1 from public.app_settings as s where s.key = p_key) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('key', p_key)::text, hint = 'errors.not_found';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'version', x.diff -> 'version', 'old', x.diff -> 'old', 'new', x.diff -> 'new', 'reason', x.reason, 'at', x.at)
      order by x.id desc)
    from (
      select a.id, a.diff, a.reason, a.at
      from private.audit_log as a
      where a.action = 'settings.update' and a.entity = 'setting' and a.entity_id = p_key
      order by a.id desc
      limit 100) as x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_settings_history(text) from public, anon, service_role;
grant execute on function public.admin_settings_history(text) to authenticated;
comment on function public.admin_settings_history(text) is
  'The saved versions of one registry key (06 §10): admin with MFA; the 100 newest settings.update audit rows as {version, old, new, reason, at}, newest first, never who saved them; "withheld" stays withheld; not_found for an unknown key; not audited.';
