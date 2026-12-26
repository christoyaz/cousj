-- B57, review-log X1-2 and X1-7 (03 §4.7, §9): the emergency share card names the trip's car once
-- features.vehicles is on. The function's previous text with the car added.
--
-- replaces: public.get_trip_share_card 20261225347000

create or replace function public.get_trip_share_card(p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.trips;
  v_booking public.bookings;
  v_found boolean;
  v_card jsonb;
  v_car jsonb;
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

  -- X1: the car, as get_trip_vehicle gives it to this caller (who sees it and the plate: review-log X1-2). One it
  -- refuses, such as a suspended driver's, is left out and the card stays.
  if private.feature('vehicles') then
    begin
      v_car := public.get_trip_vehicle(p_trip_id);
    exception when sqlstate 'PT404' then
      v_car := null;
    end;
    if v_car is not null then
      v_card := v_card || jsonb_build_object('car', v_car);
    end if;
  end if;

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
