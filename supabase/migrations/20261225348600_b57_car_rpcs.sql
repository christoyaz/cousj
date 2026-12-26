-- B57 part 2, extra X1's car RPCs (review-log X1-2, X1-3, X1-5, X1-7; 03 §1.1 to §1.3, §4; 08 AZ-10, §14.2):
-- search_vehicle_models, list_my_vehicles and upsert_vehicle (delete_vehicle and get_trip_vehicle follow). Each answers
-- invalid_input (vehicles, not_available) while features.vehicles is off, as publish_trip refuses vehicle_id.
-- publish_trip and the trip edit do not take a car yet (a later part). Two new codes: limit_reached, vehicle_in_use.

-- 08 §14.2: how many car saves a member makes in a Beirut day. It bounds the archived rows an add-and-delete loop
-- would leave for 12 months.
insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
values ('limits.vehicle_saves_per_day', '20', '{"type":"integer","minimum":1}', 'staff', true, 'limits', 'X1',
  'settings.limits.vehicle_saves_per_day.help');

create function private.assert_vehicles_on() returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.feature('vehicles') then
    perform private.invalid_input('vehicles', 'not_available');
  end if;
end;
$$;
revoke all on function private.assert_vehicles_on() from public, anon, authenticated, service_role;

-- The owner's row, plate included: only for a caller already checked to own the car.
create function private.vehicle_row(p_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', v.id, 'vehicle_model_id', v.vehicle_model_id, 'make', m.make, 'model', m.model,
    'variant', m.variant, 'category', f.category, 'powertrain', f.powertrain, 'model_year', v.model_year,
    'colour', v.colour, 'plate', v.plate, 'seats_max', v.seats_max, 'is_default', v.is_default)
  from public.vehicles as v join public.vehicle_models as m on m.id = v.vehicle_model_id
    -- An alias keeps its name and answers with its twin's figures (X1-7), as the search does.
    join public.vehicle_models as f on f.id = coalesce(m.alias_of, m.id)
  where v.id = p_id
$$;
revoke all on function private.vehicle_row(uuid) from public, anon, authenticated, service_role;

-- X1-7: the models whose make and model hold the text, or come close to it (trigrams), at most 20. An alias keeps
-- its own name and answers with its twin's figures. A year, when given, must be inside the model's range.
create function public.search_vehicle_models(p_q text, p_year integer default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_key text;
  v_like text;
begin
  perform private.assert_active_member(v_uid);
  perform private.assert_vehicles_on();
  if char_length(p_q) > 60 then
    perform private.invalid_input('q', 'max_length');
  end if;
  v_key := btrim(lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p_q, ''))));
  if char_length(v_key) < 2 then
    perform private.invalid_input('q', 'min_length');
  end if;
  -- The LIKE metacharacters are escaped: the text is never a pattern.
  v_like := '%' || replace(replace(replace(v_key, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'make', x.make, 'model', x.model, 'variant', x.variant,
      'model_year_from', x.model_year_from, 'model_year_to', x.model_year_to, 'powertrain', f.powertrain,
      'category', f.category, 'consumption_source', f.consumption_source, 'l_per_100km', f.l_per_100km,
      'kwh_per_100km', f.kwh_per_100km, 'co2_g_per_km', f.co2_g_per_km) order by x.rank)
    from (
      select m.id, m.make, m.model, m.variant, m.model_year_from, m.model_year_to, m.alias_of,
        row_number() over (order by
          (private.search_key(m.make, m.model) like v_like escape '\') desc,
          extensions.word_similarity(v_key, private.search_key(m.make, m.model)) desc,
          m.make, m.model, m.model_year_from desc, m.id) as rank
      from public.vehicle_models as m
      where m.active
        and not m.is_category_default
        and (p_year is null or p_year between m.model_year_from and m.model_year_to)
        and (private.search_key(m.make, m.model) like v_like escape '\'
          or v_key operator(extensions.<%) private.search_key(m.make, m.model))
      order by rank
      limit 20
    ) as x
    join public.vehicle_models as f on f.id = coalesce(x.alias_of, x.id)
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.search_vehicle_models(text, integer) from public, anon, service_role;
grant execute on function public.search_vehicle_models(text, integer) to authenticated;
comment on function public.search_vehicle_models(text, integer) is
  'B57, review-log X1-7: the car models matching the text, at most 20; an alias answers with its twin''s figures.';

-- X1-7: the caller's own cars that are not archived, the default first, with the full plate.
create function public.list_my_vehicles() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  perform private.assert_active_member(v_uid);
  perform private.assert_vehicles_on();
  return coalesce((
    select jsonb_agg(private.vehicle_row(v.id) order by v.is_default desc, v.created_at, v.id)
    from public.vehicles as v
    where v.owner_id = v_uid and v.archived_at is null), '[]'::jsonb);
end;
$$;
revoke all on function public.list_my_vehicles() from public, anon, service_role;
grant execute on function public.list_my_vehicles() to authenticated;
comment on function public.list_my_vehicles() is
  'B57, review-log X1-7: the caller''s active cars, with the full plate.';

-- X1-3, X1-5, X1-7: a new car (p_id null) or an edit of an active car of the caller's. Exactly one of a model and a
-- fallback category, which points at that category's default row. The plate is stored without spaces, upper-cased
-- (X1-1), and checked here so that no constraint error ever carries it to a log. The first car is the default;
-- p_is_default makes this one the default, and false leaves the default as it is. At most three active cars. The
-- answer is the owner's row; the stored replay holds the id only, so no copy of the plate is kept.
create function public.upsert_vehicle(
  p_id uuid default null, p_vehicle_model_id bigint default null, p_fallback_category text default null,
  p_model_year integer default null, p_colour text default null, p_plate text default null,
  p_is_default boolean default false, p_client_request_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_default constant boolean := coalesce(p_is_default, false);
  v_plate constant text := upper(regexp_replace(left(p_plate, 33), '\s', '', 'g'));
  v_prior jsonb;
  v_model public.vehicle_models;
  v_id uuid := p_id;
  v_count integer;
begin
  perform private.assert_active_member(v_uid);
  perform private.assert_vehicles_on();
  v_prior := private.idem_begin(v_uid, 'upsert_vehicle', p_client_request_id, jsonb_build_object('id', p_id,
    'vehicle_model_id', p_vehicle_model_id, 'fallback_category', p_fallback_category, 'model_year', p_model_year,
    'colour', p_colour, 'plate', p_plate, 'is_default', v_default));
  if v_prior is not null then
    return private.vehicle_row((v_prior ->> 'id')::uuid);
  end if;
  -- 03 §1.8, level 4: the caller's saves and deletes queue, so the cap and the one default hold.
  perform pg_advisory_xact_lock(private.lock_key('user', v_uid));

  if p_id is not null and not exists (
    select 1 from public.vehicles as v where v.id = p_id and v.owner_id = v_uid and v.archived_at is null) then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;

  if (p_vehicle_model_id is null) = (p_fallback_category is null) then
    perform private.invalid_input('vehicle_model_id', 'exactly_one');
  end if;
  if p_vehicle_model_id is not null then
    select * into v_model from public.vehicle_models as m where m.id = p_vehicle_model_id and m.active;
    if not found then
      perform private.invalid_input('vehicle_model_id', 'not_found');
    end if;
  else
    if not exists (select 1 from unnest(enum_range(null::public.vehicle_category)) as c (value)
      where c.value::text = p_fallback_category) then
      perform private.invalid_input('fallback_category', 'enum');
    end if;
    select * into v_model from public.vehicle_models as m
    where m.category = p_fallback_category::public.vehicle_category and m.is_category_default and m.active;
    if not found then
      perform private.invalid_input('fallback_category', 'not_found');
    end if;
  end if;
  if p_model_year is null or p_model_year not between v_model.model_year_from and v_model.model_year_to then
    perform private.invalid_input('model_year', 'out_of_range');
  end if;
  if p_colour is null or p_colour not in ('white', 'black', 'silver', 'grey', 'blue', 'red', 'green', 'beige',
    'brown', 'yellow', 'orange', 'other') then
    perform private.invalid_input('colour', 'enum');
  end if;
  if v_plate is null or char_length(p_plate) > 32 or v_plate !~ '^[A-Z][0-9]{1,6}$' then
    perform private.invalid_input('plate', 'format');
  end if;

  -- A car a coming ride or a series not ended uses keeps its model and plate: riders were told them. So does one
  -- whose ride ended less than an hour ago, while get_trip_vehicle still shows riders its plate.
  if p_id is not null and exists (
    select 1 from public.vehicles as v where v.id = p_id and (v.vehicle_model_id, v.plate) is distinct from (v_model.id, v_plate))
    and (exists (select 1 from public.trips as t
        where t.vehicle_id = p_id and (t.status in ('scheduled', 'boarding', 'in_progress')
          or (t.status in ('arrived', 'completed') and coalesce(t.arrived_at, t.completed_at) >= now() - interval '1 hour')))
      or exists (select 1 from public.trip_series as s where s.vehicle_id = p_id and s.status <> 'ended')) then
    raise exception using errcode = 'PT409', message = 'vehicle_in_use',
      detail = json_build_object('rule', 'identity')::text, hint = 'errors.vehicle_in_use';
  end if;

  select count(*) into v_count from public.vehicles as v where v.owner_id = v_uid and v.archived_at is null;
  if p_id is null and v_count >= 3 then
    raise exception using errcode = 'PT409', message = 'limit_reached',
      detail = json_build_object('max', 3)::text, hint = 'errors.limit_reached';
  end if;
  perform private.rl_hit('upsert_vehicle', v_uid::text,
    (private.setting('limits.vehicle_saves_per_day') #>> '{}')::integer, interval '1 day');

  if v_default then
    update public.vehicles as v set is_default = false
    where v.owner_id = v_uid and v.is_default and v.archived_at is null and v.id is distinct from p_id;
  end if;
  if p_id is null then
    insert into public.vehicles (owner_id, vehicle_model_id, model_year, colour, plate, is_default)
    values (v_uid, v_model.id, p_model_year, p_colour, v_plate, v_default or v_count = 0)
    returning id into v_id;
  else
    update public.vehicles as v set vehicle_model_id = v_model.id, model_year = p_model_year, colour = p_colour,
      plate = v_plate, is_default = v.is_default or v_default
    where v.id = p_id;
  end if;

  perform private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('id', v_id));
  return private.vehicle_row(v_id);
end;
$$;
revoke all on function public.upsert_vehicle(uuid, bigint, text, integer, text, text, boolean, uuid)
  from public, anon, service_role;
grant execute on function public.upsert_vehicle(uuid, bigint, text, integer, text, text, boolean, uuid)
  to authenticated;
comment on function public.upsert_vehicle(uuid, bigint, text, integer, text, text, boolean, uuid) is
  'B57, review-log X1-3, X1-5, X1-7: add or edit a car of the caller''s; at most three.';
