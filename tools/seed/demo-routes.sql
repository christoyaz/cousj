-- What the demo's saved routes are asked for (design 04 §3.3.5; tools/seed/demo-routes.ts): the routing dataset, the
-- snap and simplify settings, and every pair of an active public place and an active campus that a pin may be in
-- (trip.pin_distance_km, straight line). One row of JSON; public points only.
select json_build_object(
  'version', private.setting('route.osrm_dataset_version') #>> '{}',
  'max_snap_m', (private.setting('route.max_snap_m') #>> '{}')::integer,
  'tolerance_m', (private.setting('route.simplify_tolerance_m') #>> '{}')::integer,
  'pairs', coalesce((
    select json_agg(json_build_object(
      'place', json_build_array(extensions.st_x(p.location::extensions.geometry),
        extensions.st_y(p.location::extensions.geometry)),
      'campus', json_build_array(extensions.st_x(c.location::extensions.geometry),
        extensions.st_y(c.location::extensions.geometry))) order by p.id, c.id)
    from public.places p
    cross join public.campuses c
    where p.active and c.active and p.kind <> 'campus_gate'
      and extensions.st_distance(p.location, c.location)
        between (private.setting('trip.pin_distance_km') ->> 'min')::numeric * 1000
        and (private.setting('trip.pin_distance_km') ->> 'max')::numeric * 1000
  ), '[]'::json));
