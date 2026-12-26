-- B57, extra X1 (design 04 §8.1; review-log X1-2): the impact figures use the members' own cars. The litres a
-- passenger did not burn are their default car's, and the detour is burnt by the trip's car. Without one, the
-- default 8.0 L/100 km stays. Only the function changes; records already frozen stay as they are (02 §6.11.7).
--
-- replaces: private.freeze_impact 20261225349400

-- One row per completed seat of the trip that has real distances; again, it writes nothing.
create or replace function private.freeze_impact(p_trip_id uuid, p_now timestamptz) returns void
language sql volatile set search_path = ''
as $$
  with trip as (
    select t.id, t.campus_id, t.direction, (t.departure_at at time zone 'Asia/Beirut')::date as occurred_on,
      greatest(0, t.route_distance_m - t.base_distance_m) as detour_m, t.route_status = 'stale' as stale,
      -- The driver's car burns the detour; 8.0 without one, or for one with no litres figure (electric).
      coalesce((select f.l_per_100km from public.vehicles as v
        join public.vehicle_models as m on m.id = v.vehicle_model_id
        join public.vehicle_models as f on f.id = coalesce(m.alias_of, m.id) where v.id = t.vehicle_id), 8.0) as driver_l
    from public.trips as t
    -- 'stale': a stop was removed or added and the route recompute has not applied (B36). The last real route (it has
    -- a dataset version; an estimate has none, 04 §3.7) still describes the drive after a removal, so one rider's cancel
    -- or absence does not take the others' figures away. It never ran by an added stop (a weekly renewal), which has no
    -- leg: then nothing is written for the trip.
    where t.id = p_trip_id
      and (t.route_status = 'ready' or t.route_status = 'stale' and t.osrm_dataset_version is not null)
      and t.route_distance_m is not null and t.base_distance_m is not null
      and not (t.route_status = 'stale' and exists (select 1 from public.trip_stops as n
        where n.trip_id = t.id and n.status <> 'removed' and n.seq > 0 and n.leg_distance_m is null))
  ), seats as (
    -- A weekly seat's later dates are booked without a quote (B37): the same pin and campus, so the distance of the
    -- seat's first booking.
    select b.id, coalesce(b.direct_distance_m, (select f.direct_distance_m from public.bookings as f
        where f.series_booking_id = b.series_booking_id and f.direct_distance_m is not null
        order by f.created_at, f.id limit 1)) as direct_m, s.seq,
      case coalesce(p.commute_counterfactual, 'not_answered')
        when 'drive_alone' then 1.0 when 'dropped_off' then 1.0 when 'not_answered' then 0.5 else 0.0 end as s_p,
      -- The car the passenger left at home: their default one. No default car: 8.0. An electric one has no litres
      -- figure and stays null: no petrol was saved.
      case when c.id is null then 8.0 else c.l_per_100km end as l_cf,
      pg_catalog.count(*) over () as riders
    from public.bookings as b
    left join public.trip_stops as s on s.id = b.pickup_stop_id
    left join public.profile_private as p on p.user_id = b.passenger_id
    -- An alias (a local name) has its twin's figure, as the car's own page shows it (02 §6.11.1).
    left join lateral (select f.id, f.l_per_100km from public.vehicles as v
      join public.vehicle_models as m on m.id = v.vehicle_model_id
      join public.vehicle_models as f on f.id = coalesce(m.alias_of, m.id)
      where v.owner_id = b.passenger_id and v.is_default and v.archived_at is null) as c on true
    where b.trip_id = p_trip_id and b.status = 'completed'
  ), legs as (
    -- Km on board: the legs after the passenger's pickup (to campus), or up to their drop-off (from campus).
    -- While the route is stale, a stop removed since it was written is still part of it, and only such a stop still
    -- has a leg (trips_drop_removed_legs below).
    select x.id, x.direct_m, x.s_p, x.riders, x.l_cf, t.id as trip_id, t.campus_id, t.occurred_on, t.detour_m, t.driver_l,
      (select case when pg_catalog.count(*) = pg_catalog.count(l.leg_distance_m)
          then pg_catalog.sum(l.leg_distance_m)::integer end
        from public.trip_stops as l
        where l.trip_id = t.id and (l.status <> 'removed' or t.stale and l.leg_distance_m is not null) and l.seq > 0
          and case when t.direction = 'to_campus' then l.seq > x.seq else l.seq <= x.seq end) as on_board_m
    from seats as x cross join trip as t
  )
  insert into public.impact_records (booking_id, trip_id, campus_id, occurred_on, on_board_m, direct_m, detour_share_m,
    s_p, l_cf_per_100km, k, litres_avoided_ml, co2_avoided_g, method_version, created_at)
  select l.id, l.trip_id, l.campus_id, l.occurred_on, l.on_board_m, l.direct_m, d.share_m, l.s_p, l.l_cf, 1.0,
    coalesce(f.litres_avoided_ml, 0), coalesce(f.co2_avoided_g, 0), 'v1', p_now
  from legs as l
  cross join lateral (select pg_catalog.round(l.detour_m::numeric / l.riders)::integer as share_m) as d
  cross join lateral private.impact_figures(l.direct_m, l.s_p, l.l_cf, 1.0, d.share_m, l.driver_l) as f
  where l.direct_m is not null and l.on_board_m is not null
  on conflict (booking_id) do nothing;
$$;
revoke all on function private.freeze_impact(uuid, timestamptz) from public, anon, authenticated, service_role;
