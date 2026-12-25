-- B79, extra X5 (Urgence): the emergency numbers setting and the trip share card (03 §4.7, §9 X5; 05 M50; 06 §9.10;
-- 02 §6.11.8; 08 §23 X5; review-log X1-7). features.urgence stays false. No new table or column.
--
-- get_trip_share_card: the facts a member shares through the OS share sheet, for a participant of a trip that is
-- scheduled, boarding or running: the trip's driver, or a passenger whose seat is confirmed or boarded (never across
-- a block, as get_trip). No point, no other rider for a passenger, nothing of a live location. The car's model,
-- colour and plate join it with X1 (B57a): no vehicle is stored yet.

-- 06 §9.10: {number, label, service, source_url, checked_on}; 112 stays first; every row has its source and date.
-- A trigger, so every write path meets the rules (admin_update_settings included) without re-creating the shared
-- private.check_setting_rules.
create function private.check_urgence_numbers() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_row jsonb;
  v_date date;
begin
  if jsonb_typeof(new.value) <> 'array' then
    perform private.invalid_input(new.key, 'shape');
  end if;
  if jsonb_array_length(new.value) > 8 then
    perform private.invalid_input(new.key, 'max_length');
  end if;
  for v_row in select e from jsonb_array_elements(new.value) as e loop
    if jsonb_typeof(v_row) <> 'object' or (select count(*) from jsonb_object_keys(v_row)) <> 5
       or not (v_row ?& array['number', 'label', 'service', 'source_url', 'checked_on'])
       or exists (select 1 from jsonb_each(v_row) as f where jsonb_typeof(f.value) <> 'string') then
      perform private.invalid_input(new.key, 'shape');
    end if;
    if exists (select 1 from jsonb_each_text(v_row) as f where f.value <> btrim(f.value) or f.value ~ '[[:cntrl:]]') then
      perform private.invalid_input(new.key, 'text');
    end if;
    if v_row ->> 'number' !~ '^[0-9]{3,8}$' then
      perform private.invalid_input(new.key, 'number');
    end if;
    if not (char_length(v_row ->> 'label') between 3 and 40 and private.is_clean_text(v_row ->> 'label', 40)
        and char_length(v_row ->> 'service') between 3 and 60 and private.is_clean_text(v_row ->> 'service', 60)) then
      perform private.invalid_input(new.key, 'max_length');
    end if;
    if not (char_length(v_row ->> 'source_url') <= 2048 and v_row ->> 'source_url' ~ '^https://[^[:space:]]+$') then
      perform private.invalid_input(new.key, 'https');
    end if;
    -- YYYY-MM-DD that the calendar has: a date that rolls over or does not parse is refused.
    v_date := null;
    begin
      if v_row ->> 'checked_on' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        v_date := (v_row ->> 'checked_on')::date;
      end if;
    exception when others then
      v_date := null;
    end;
    if v_date is null or v_date > (now() at time zone 'Asia/Beirut')::date then
      perform private.invalid_input(new.key, 'date');
    end if;
  end loop;
  -- After the rows' shapes, so a broken row is reported as such; an empty list has no 112 either.
  if new.value #>> '{0,number}' is distinct from '112' then
    perform private.invalid_input(new.key, 'required_112');
  end if;
  if (select count(distinct e ->> 'number') from jsonb_array_elements(new.value) as e) <> jsonb_array_length(new.value) then
    perform private.invalid_input(new.key, 'duplicate');
  end if;
  return new;
end;
$$;
revoke all on function private.check_urgence_numbers() from public, anon, authenticated, service_role;

create trigger app_settings_urgence_numbers before insert or update on public.app_settings
  for each row when (new.key = 'urgence.numbers') execute function private.check_urgence_numbers();

-- The card and the app read the row: no path removes or renames it.
create function private.keep_urgence_numbers() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception using errcode = 'PT403', message = 'forbidden',
    detail = json_build_object('key', old.key)::text, hint = 'errors.forbidden';
end;
$$;
revoke all on function private.keep_urgence_numbers() from public, anon, authenticated, service_role;

create trigger app_settings_urgence_numbers_delete before delete on public.app_settings
  for each row when (old.key = 'urgence.numbers') execute function private.keep_urgence_numbers();
create trigger app_settings_urgence_numbers_rename before update of key on public.app_settings
  for each row when (old.key = 'urgence.numbers' and new.key <> old.key)
  execute function private.keep_urgence_numbers();

-- research 09 §7.1: the three numbers, each with its primary source, checked Sat 26 Sep 2026.
insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
values ('urgence.numbers', '[
    {"number": "112", "label": "Police", "service": "Internal Security Forces",
     "source_url": "https://www.isf.gov.lb/en", "checked_on": "2026-09-26"},
    {"number": "140", "label": "Red Cross", "service": "Lebanese Red Cross ambulance",
     "source_url": "https://www.redcross.org.lb/get-in-touch/", "checked_on": "2026-09-26"},
    {"number": "125", "label": "Civil Defence", "service": "Lebanese Civil Defence",
     "source_url": "https://civildefense.gov.lb/", "checked_on": "2026-09-26"}
  ]'::jsonb, '{"type":"array"}', 'member', true, 'urgence', 'X5', 'settings.urgence.numbers.help');

create function public.get_trip_share_card(p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.trips;
  v_booking public.bookings;
  v_found boolean;
  v_card jsonb;
begin
  perform private.assert_active_member(v_uid);
  select * into v from public.trips as t where t.id = p_trip_id;
  v_found := found;
  if v_found and v.driver_id is distinct from v_uid then
    select * into v_booking from public.bookings as b
    where b.trip_id = p_trip_id and b.passenger_id = v_uid and b.status in ('confirmed', 'boarded', 'completed')
    order by b.confirmed_at desc limit 1;
  end if;
  if not v_found
    or (v.driver_id is distinct from v_uid
      and (v_booking.id is null or private.is_blocked_between(v_uid, v.driver_id))) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  if not private.feature('urgence') then
    perform private.invalid_input('urgence', 'not_available');
  end if;
  if v.status not in ('scheduled', 'boarding', 'in_progress') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v.status,
        'allowed', array['scheduled', 'boarding', 'in_progress'])::text, hint = 'errors.invalid_state';
  end if;

  v_card := jsonb_build_object(
    -- A short handle for a phone call with the university, taken from the id: nothing stored.
    'ref', upper(left(v.id::text, 4)),
    'direction', v.direction,
    'campus_short_name', (select c.short_name from public.campuses as c where c.id = v.campus_id),
    'area_label', v.home_label,
    'departure_at', v.departure_at,
    'latest_arrival_at', v.latest_arrival_at,
    'numbers', private.setting('urgence.numbers'));

  if v.driver_id = v_uid then
    return v_card || jsonb_build_object(
      'relation', 'driver',
      -- S0-34: the full names of the live seats; private.person hides a rider as everywhere else (DM-7).
      'passenger_names', coalesce((
        select jsonb_agg((y.rider ->> 'first_name') || ' ' || (y.rider ->> 'last_name')
          order by y.confirmed_at, y.id)
        from (select b.id, b.confirmed_at, private.person(v_uid, b.passenger_id) as rider
              from public.bookings as b
              where b.trip_id = v.id and b.status in ('confirmed', 'boarded')) as y
        where y.rider is not null), '[]'));
  end if;

  if v_booking.status not in ('confirmed', 'boarded') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'booking', 'state', v_booking.status,
        'allowed', array['confirmed', 'boarded'])::text, hint = 'errors.invalid_state';
  end if;
  return v_card || jsonb_build_object(
    'relation', 'passenger',
    'driver_name', (select (p.rider ->> 'first_name') || ' ' || (p.rider ->> 'last_name')
      from (select private.person(v_uid, v.driver_id) as rider) as p),
    'booking_status', v_booking.status,
    -- From campus everyone boards at the campus, and the seat's stored label is the drop-off (03 §3.7).
    'pickup_label', case when v.direction = 'from_campus' then v_card ->> 'campus_short_name'
      else v_booking.pickup_label end,
    'dropoff_label', case when v.direction = 'from_campus' then v_booking.pickup_label end,
    'pickup_at', private.pickup_at(v_booking.id));
end;
$$;
revoke all on function public.get_trip_share_card(uuid) from public, anon;
grant execute on function public.get_trip_share_card(uuid) to authenticated;
comment on function public.get_trip_share_card(uuid) is
  'B79, X5: the trip facts a participant shares through the OS share sheet, with the emergency numbers.';
