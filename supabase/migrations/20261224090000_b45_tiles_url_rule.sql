-- B45 (06 §9.10, 04 §4.1): map.tiles_url could not be saved in the form the app, tools/tiles/build.ts and deploy.sh
-- use, pmtiles://https://…. The function is 20261221240000's, changed in that one rule. Forward-only.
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
    -- The self-hosted tiles are one PMTiles archive (04 §4.1): only map.tiles_url may also read
    -- pmtiles://https://<host>[:port]/<path>.pmtiles, with no user, query or fragment.
    if v_text <> '' and not (char_length(v_text) <= 2048
        and (v_text ~ '^https://[^[:space:]]+$'
          or (p_key = 'map.tiles_url' and v_text ~
            '^pmtiles://https://[A-Za-z0-9-]+([.][A-Za-z0-9-]+)*(:[0-9]{1,5})?/([A-Za-z0-9._-]+/)*[A-Za-z0-9_-][A-Za-z0-9._-]*[.]pmtiles$'))) then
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
