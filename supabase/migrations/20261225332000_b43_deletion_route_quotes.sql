-- B43 (design 02 "Account deletion"; 08 §20.4, §20.7): a route quote holds the points of other members than the one who asked: a
-- passenger's exact point in a driver's quote (the request's pickup, the pin, a booked stop), and the driver's origin, their home
-- point, in an invite quote the passenger asked. svc.delete_account removes only the member's own quotes. A BEFORE DELETE trigger
-- on public.profiles takes the others, so svc.delete_account's text is not touched (other pending parts rebuild it). The function
-- has removed the member's ride requests by then, so a quote naming a request that is gone goes (a bare profile delete still finds
-- the request by its passenger); their pins, seats and trips still name them.
-- private.route_cache is left alone: it never holds a member's pin (04 §3.3.5) and its key names nobody.

create function private.clear_member_route_quotes() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from private.route_quotes as q
  where (q.subject_request_id is not null
      and not exists (select 1 from public.ride_requests as r where r.id = q.subject_request_id))
    or q.subject_request_id in (select r.id from public.ride_requests as r where r.passenger_id = old.id)
    or q.subject_passenger_request_id in (select p.id from public.passenger_requests as p where p.passenger_id = old.id)
    -- A booked stop is in every later quote of the trip, whoever it is for.
    or q.trip_id in (select b.trip_id from public.bookings as b where b.passenger_id = old.id)
    -- Every quote of a trip starts at its driver's origin, whoever asked for it.
    or q.trip_id in (select t.id from public.trips as t where t.driver_id = old.id);
  return old;
end;
$$;
revoke all on function private.clear_member_route_quotes() from public, anon, authenticated, service_role;
comment on function private.clear_member_route_quotes() is
  'B43: trigger function; before a profile is deleted, deletes the route quotes that may hold the member''s exact points.';
create trigger profiles_clear_member_route_quotes before delete on public.profiles
  for each row execute function private.clear_member_route_quotes();

-- replaces: private.apply_insertion_quote 20261128234000
-- private.apply_insertion_quote: the text of 20261128234000_b33_accept.sql (its only definition on main) with the not-found
-- check after the quote read. Without it a vanished quote ended as a not-null violation whose detail is the failing row.
create or replace function private.apply_insertion_quote(
  p_trip_id uuid,
  p_quote_id uuid,
  p_booking_id uuid,
  p_now timestamptz
) returns integer
language plpgsql volatile set search_path = ''
as $$
declare
  v_trip public.trips;
  v_quote private.route_quotes;
  v_booking public.bookings;
  v_request public.ride_requests;
  v_threshold integer;
  v_moved uuid[];
  v_arrival timestamptz;
  v_stop jsonb;
  v_new jsonb;
  v_eta timestamptz;
  v_stop_id uuid;
  v record;
begin
  select * into v_quote from private.route_quotes as q where q.id = p_quote_id;
  -- The quote can go between the caller's check and this read: the check's own refusal, and nothing is saved.
  if not found then
    perform private.invalid_input('p_route_quote_id', 'quote_unknown');
  end if;
  select * into v_booking from public.bookings as b where b.id = p_booking_id;
  select * into v_request from public.ride_requests as r where r.id = v_booking.ride_request_id;
  v_threshold := (private.setting('route.shift_notify_threshold_s') #>> '{}')::integer;
  v_arrival := (v_quote.stops -> (jsonb_array_length(v_quote.stops) - 1) ->> 'eta_at')::timestamptz;

  update public.trips as t set route_line = v_quote.route_line, route_distance_m = v_quote.distance_m,
    route_duration_s = v_quote.duration_s, planned_arrival_at = v_arrival,
    window_end_at = coalesce(t.latest_arrival_at, v_arrival, t.departure_at + interval '2 hours') + interval '30 minutes',
    route_status = (case when v_quote.estimated or v_quote.provider = 'fallback' then 'estimated' else 'ready' end)::public.route_status,
    osrm_dataset_version = v_quote.osrm_dataset_version,
    seats_booked = t.seats_booked + 1, route_version = t.route_version + 1
  where t.id = p_trip_id
  returning * into v_trip;

  -- DL-3: the existing pickups the quote moves later by more than the threshold (its shifts, 04 §3.3.3 step 5).
  v_moved := array(select (h ->> 'stop_id')::uuid from jsonb_array_elements(v_quote.shifts) as h
    where (h ->> 'shift_s')::integer > v_threshold);
  for v in
    select b.id, b.passenger_id from public.bookings as b join public.trip_stops as s on s.booking_id = b.id
    where s.trip_id = p_trip_id and s.kind = 'pickup' and s.id = any (v_moved) and b.status in ('confirmed', 'boarded')
    order by b.id
    for update of b
  loop
    update public.bookings as b set free_cancel_until = v_trip.departure_at where b.id = v.id;
    if v.passenger_id is not null then
      perform private.emit('trip.route_changed', v.passenger_id,
        jsonb_build_object('trip_id', v_trip.id, 'booking_id', v.id, 'campus_id', v_trip.campus_id,
          'direction', v_trip.direction),
        'trip.route_changed:' || v.id::text || ':' || v_trip.route_version::text, p_now);
    end if;
  end loop;

  for v_stop in
    select s.x from jsonb_array_elements(v_quote.stops) with ordinality as s (x, o)
    where s.x ->> 'stop_id' is not null
    order by s.o desc
  loop
    v_eta := (v_stop ->> 'eta_at')::timestamptz;
    update public.trip_stops as ts set seq = (v_stop ->> 'seq')::smallint, planned_eta_at = v_eta,
      leg_distance_m = (v_stop ->> 'leg_distance_m')::integer, leg_duration_s = (v_stop ->> 'leg_duration_s')::integer,
      promised_at = case when ts.kind = 'pickup' and ts.id = any (v_moved) then greatest(ts.promised_at, v_eta)
        else ts.promised_at end
    where ts.id = (v_stop ->> 'stop_id')::uuid and ts.trip_id = p_trip_id;
  end loop;

  select s.x into v_new from jsonb_array_elements(v_quote.stops) as s (x) where s.x ->> 'stop_id' is null;
  v_eta := (v_new ->> 'eta_at')::timestamptz;
  insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at,
    leg_distance_m, leg_duration_s)
  values (p_trip_id, (v_new ->> 'seq')::smallint, (v_new ->> 'kind')::public.stop_kind, v_booking.passenger_id,
    v_booking.id, v_request.pickup_point, v_request.pickup_label, v_eta,
    case when v_new ->> 'kind' = 'pickup' then v_eta end,
    (v_new ->> 'leg_distance_m')::integer, (v_new ->> 'leg_duration_s')::integer)
  returning id into v_stop_id;
  update public.bookings as b set pickup_stop_id = v_stop_id where b.id = p_booking_id;
  return v_trip.route_version;
end;
$$;
revoke all on function private.apply_insertion_quote(uuid, uuid, uuid, timestamptz)
  from public, anon, authenticated, service_role;
comment on function private.apply_insertion_quote(uuid, uuid, uuid, timestamptz) is
  'B33: writes an accepted insert or invite quote onto the trip and its stops; invalid_input quote_unknown if the quote is gone.';
