-- B57 part 3, extra X1's last car calls (review-log X1-2, X1-7; 03 §1.1 to §1.3; 08 AZ-10): delete_vehicle and
-- get_trip_vehicle, refused while features.vehicles is off as the others are.

-- X1-7: the owner archives a car. Refused while a ride not yet over, or a series not ended, uses it. A repeat on an
-- archived car answers the same, and a deleted default passes to the oldest car left.
create function public.delete_vehicle(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_car public.vehicles;
  v_departure timestamptz;
begin
  perform private.assert_active_member(v_uid);
  perform private.assert_vehicles_on();
  perform pg_advisory_xact_lock(private.lock_key('user', v_uid));
  select * into v_car from public.vehicles as v where v.id = p_id and v.owner_id = v_uid;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;
  if v_car.archived_at is not null then
    return jsonb_build_object('id', v_car.id);
  end if;

  select min(t.departure_at) into v_departure from public.trips as t
  where t.vehicle_id = v_car.id and t.status in ('scheduled', 'boarding', 'in_progress');
  if v_departure is not null or exists (
    select 1 from public.trip_series as s where s.vehicle_id = v_car.id and s.status <> 'ended') then
    raise exception using errcode = 'PT409', message = 'vehicle_in_use',
      detail = json_build_object('departure_at', v_departure)::text, hint = 'errors.vehicle_in_use';
  end if;

  update public.vehicles as v set archived_at = now(), is_default = false where v.id = v_car.id;
  if v_car.is_default then
    update public.vehicles as v set is_default = true
    where v.id = (select o.id from public.vehicles as o where o.owner_id = v_uid and o.archived_at is null
      order by o.created_at, o.id limit 1);
  end if;
  return jsonb_build_object('id', v_car.id);
end;
$$;
revoke all on function public.delete_vehicle(uuid) from public, anon, service_role;
grant execute on function public.delete_vehicle(uuid) to authenticated;
comment on function public.delete_vehicle(uuid) is
  'B57, review-log X1-7: archive a car of the caller''s that no coming or running ride uses.';

-- X1-2: the car of a trip the caller is linked to (the driver, or private.rls_trip_linked), null when the trip has
-- none. The plate goes only to the driver and to a confirmed or boarded passenger, up to one hour after the trip's
-- end (a seat completed by the arrival keeps it for that hour); everyone else linked reads make, model and colour.
-- A suspended or banned caller or driver, and a blocked pair, get not_found, as an unknown trip does.
create function public.get_trip_vehicle(p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_trip public.trips;
  v_plate boolean;
begin
  if not private.is_active_member(v_uid) then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;
  perform private.assert_vehicles_on();
  select * into v_trip from public.trips as t where t.id = p_trip_id;
  if not found
    or v_trip.driver_id is null
    or (v_trip.driver_id <> v_uid and (
      not private.rls_trip_linked(p_trip_id)
      or private.is_blocked_between(v_uid, v_trip.driver_id)
      or exists (select 1 from public.profile_private as pp where pp.user_id = v_trip.driver_id
        and (pp.account_status in ('banned', 'deleting')
          or (pp.account_status = 'suspended' and pp.suspended_until > now()))))) then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;

  v_plate := case
      when v_trip.status in ('scheduled', 'boarding', 'in_progress') then true
      when v_trip.status in ('arrived', 'completed')
        then coalesce(v_trip.arrived_at, v_trip.completed_at) >= now() - interval '1 hour'
      else false
    end
    and (v_trip.driver_id = v_uid or exists (
      select 1 from public.bookings as b where b.trip_id = p_trip_id and b.passenger_id = v_uid
        and b.status in ('confirmed', 'boarded', 'completed')));

  return (
    select jsonb_build_object('make', m.make, 'model', m.model, 'category', f.category, 'colour', v.colour,
      'plate', case when v_plate then v.plate end)
    from public.vehicles as v join public.vehicle_models as m on m.id = v.vehicle_model_id
      join public.vehicle_models as f on f.id = coalesce(m.alias_of, m.id)
    where v.id = v_trip.vehicle_id and v.owner_id = v_trip.driver_id
      -- A deleted car is hidden from everyone but its owner once nobody may read its plate (X1-7).
      and (v.archived_at is null or v_trip.driver_id = v_uid or v_plate));
end;
$$;
revoke all on function public.get_trip_vehicle(uuid) from public, anon, service_role;
grant execute on function public.get_trip_vehicle(uuid) to authenticated;
comment on function public.get_trip_vehicle(uuid) is
  'B57, review-log X1-2: the trip''s car; the plate to the driver and a confirmed, boarded or completed passenger, to the trip''s end + 1 h.';
