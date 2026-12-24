-- B29: an estimated weekly occurrence gets the straight line from its start to its end (design 04 E6, "an estimated
-- straight line counts"; 04 §3.7). A series stores no line for an estimated quote, so its occurrences had none, and
-- search_trips, the pin search and invites never saw them (they need trips.route_line). The function is re-created
-- whole (forward-only) from 20261217040000_b29_materialise.sql with that one update added; the series row is
-- unchanged and route_status stays 'estimated'. The last statement gives the line to the occurrences already saved
-- without one; only scheduled ones, so retention's nulling of ended trips is untouched.
create or replace function private.copy_series_route(p_series uuid, p_trip uuid) returns void
language plpgsql set search_path = ''
as $$
declare
  v_series public.trip_series;
  v_trip public.trips;
  v_campus public.campuses;
  v_to boolean;
begin
  select * into strict v_series from public.trip_series as s where s.id = p_series;
  select * into strict v_trip from public.trips as t where t.id = p_trip and t.series_id = p_series;
  select * into strict v_campus from public.campuses as c where c.id = v_trip.campus_id;
  v_to := v_trip.direction = 'to_campus';
  update public.trips as t
  set route_line = v_series.route_line, route_distance_m = v_series.route_distance_m,
    route_duration_s = v_series.route_duration_s, base_distance_m = v_series.route_distance_m,
    base_duration_s = v_series.route_duration_s,
    route_status = (case when v_series.route_line is null then 'estimated' else 'ready' end)::public.route_status
  where t.id = p_trip;
  insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at, leg_distance_m, leg_duration_s)
  select p_trip, s.seq, s.kind::public.stop_kind, s.owner_id, s.point, s.label, s.eta, s.leg_m, s.leg_s
  from (values
    (0, 'origin', case when v_to then v_trip.driver_id end, case when v_to then v_trip.home_pin else v_campus.location end,
      case when v_to then v_trip.home_label else v_campus.short_name end, v_trip.departure_at, null::integer, null::integer),
    (1, 'destination', case when v_to then null else v_trip.driver_id end,
      case when v_to then v_campus.location else v_trip.home_pin end,
      case when v_to then v_campus.short_name else v_trip.home_label end, v_trip.planned_arrival_at,
      v_series.route_distance_m, v_series.route_duration_s)
  ) as s (seq, kind, owner_id, point, label, eta, leg_m, leg_s);
  if v_series.route_line is null then
    update public.trips as t set route_line = extensions.st_makeline(
      (case when v_to then t.home_pin else v_campus.location end)::extensions.geometry,
      (case when v_to then v_campus.location else t.home_pin end)::extensions.geometry)::extensions.geography
    where t.id = p_trip;
  end if;
end;
$$;
revoke all on function private.copy_series_route(uuid, uuid) from public, anon, authenticated, service_role;

update public.trips as t set route_line = extensions.st_makeline(o.point::extensions.geometry,
  d.point::extensions.geometry)::extensions.geography
from public.trip_stops as o, public.trip_stops as d
where t.series_id is not null and t.route_line is null and t.status = 'scheduled'
  and o.trip_id = t.id and o.kind = 'origin' and d.trip_id = t.id and d.kind = 'destination'
  and o.point is not null and d.point is not null;
