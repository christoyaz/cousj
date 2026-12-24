-- B94 (review-log X7-5; 05 M17; 08 §23 X7): public.search_places(p_query), the named places a member can jump the map
-- to: landmarks, meeting points, highway exits and the town and village names (kind 'locality') seeded from our own
-- OpenStreetMap extract. No geocoder is called, so nothing a member types leaves our servers. Behind
-- features.place_search.
--
-- A locality is only for this search. Every other reader of places keeps what it showed before: the pin's and a
-- stop's area labels, the quote's labels, the pin screen's list and the console's places list leave localities out,
-- and the console cannot add, change or close one. The functions below are re-created from their current bodies
-- with that one filter.

CREATE OR REPLACE FUNCTION private.point_area(p_point geography)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with st as (
    select extensions.st_y(p_point::extensions.geometry)::numeric as lat,
      extensions.st_x(p_point::extensions.geometry)::numeric as lng),
  lv as (
    select st.lat, st.lng, exists (
        select 1 from (values (33.80, 34.02, 35.46, 35.66), (34.38, 34.47, 35.78, 35.87),
          (33.53, 33.59, 35.35, 35.41), (33.82, 33.87, 35.87, 35.94)) as b (lat0, lat1, lng0, lng1)
        where (floor(st.lat / 0.0074) + 0.5) * 0.0074 between b.lat0 and b.lat1
          and (floor(st.lng / 0.0090) + 0.5) * 0.0090 between b.lng0 and b.lng1) as busy
    from st),
  sz as (
    select lv.busy, lv.lat, lv.lng,
      case when lv.busy then 0.0037 else 0.0074 end as dp,
      case when lv.busy then 0.0045 else 0.0090 end as dl
    from lv),
  cells as (
    select sz.busy, sz.dp, sz.dl, floor(sz.lat / sz.dp)::bigint as ci, floor(sz.lng / sz.dl)::bigint as cj from sz),
  edges as (
    select cells.*, get_byte(decode(md5(format('%s:%s:%s', case when cells.busy then 'b' else 'q' end, cells.ci,
      cells.cj)), 'hex'), 0) % 4 as e
    from cells),
  areas as (
    select edges.busy,
      round(case edges.e when 0 then (edges.ci + 1) * edges.dp + 0.000235 when 1 then edges.ci * edges.dp - 0.000235
        else (edges.ci + 0.5) * edges.dp end, 6) as lat,
      round(case edges.e when 2 then (edges.cj + 1) * edges.dl + 0.000285 when 3 then edges.cj * edges.dl - 0.000285
        else (edges.cj + 0.5) * edges.dl end, 6) as lng
    from edges),
  pts as (
    select areas.*, extensions.st_setsrid(extensions.st_makepoint(areas.lng::double precision,
      areas.lat::double precision), 4326)::extensions.geography as centre
    from areas)
  select jsonb_build_object('centre', jsonb_build_object('lat', pts.lat, 'lng', pts.lng),
    'radius_m', case when pts.busy then 500 else 1000 end,
    'locality', (select pl.locality from public.places as pl
      where pl.active and pl.kind <> 'locality' and extensions.st_dwithin(pl.location, pts.centre, 5000)
      order by extensions.st_distance(pl.location, pts.centre), pl.id limit 1))
  from pts
$function$;

CREATE OR REPLACE FUNCTION private.stop_view(p_trip_id uuid, p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
  if p_mode is null or p_mode not in ('exact', 'snapped', 'area') then
    perform private.invalid_input('mode', 'one_of');
  end if;
  if p_mode = 'area' then
    return coalesce((
      with st as (
        select ts.kind::text as kind, ts.seq,
          extensions.st_y(ts.point::extensions.geometry)::numeric as lat,
          extensions.st_x(ts.point::extensions.geometry)::numeric as lng
        from public.trip_stops as ts
        where ts.trip_id = p_trip_id and ts.kind in ('pickup', 'dropoff') and ts.status <> 'removed'
          and ts.point is not null),
      lv as (
        select st.kind, st.seq, st.lat, st.lng, exists (
            select 1 from (values (33.80, 34.02, 35.46, 35.66), (34.38, 34.47, 35.78, 35.87),
              (33.53, 33.59, 35.35, 35.41), (33.82, 33.87, 35.87, 35.94)) as b (lat0, lat1, lng0, lng1)
            where (floor(st.lat / 0.0074) + 0.5) * 0.0074 between b.lat0 and b.lat1
              and (floor(st.lng / 0.0090) + 0.5) * 0.0090 between b.lng0 and b.lng1) as busy
        from st),
      sz as (
        select lv.kind, lv.seq, lv.busy, lv.lat, lv.lng,
          case when lv.busy then 0.0037 else 0.0074 end as dp,
          case when lv.busy then 0.0045 else 0.0090 end as dl
        from lv),
      cells as (
        select sz.kind, sz.busy, sz.dp, sz.dl, floor(sz.lat / sz.dp)::bigint as ci, floor(sz.lng / sz.dl)::bigint as cj,
          count(*)::integer as n, min(sz.seq) as first_seq
        from sz group by sz.kind, sz.busy, sz.dp, sz.dl, floor(sz.lat / sz.dp), floor(sz.lng / sz.dl)),
      edges as (
        select cells.*, get_byte(decode(md5(format('%s:%s:%s', case when cells.busy then 'b' else 'q' end, cells.ci,
          cells.cj)), 'hex'), 0) % 4 as e
        from cells),
      areas as (
        select edges.kind, edges.n, edges.first_seq, edges.busy,
          round(case edges.e when 0 then (edges.ci + 1) * edges.dp + 0.000235 when 1 then edges.ci * edges.dp - 0.000235
            else (edges.ci + 0.5) * edges.dp end, 6) as lat,
          round(case edges.e when 2 then (edges.cj + 1) * edges.dl + 0.000285 when 3 then edges.cj * edges.dl - 0.000285
            else (edges.cj + 0.5) * edges.dl end, 6) as lng
        from edges),
      pts as (
        select areas.*, extensions.st_setsrid(extensions.st_makepoint(areas.lng::double precision,
          areas.lat::double precision), 4326)::extensions.geography as centre
        from areas)
      select jsonb_agg(jsonb_build_object('kind', pts.kind,
          'centre', jsonb_build_object('lat', pts.lat, 'lng', pts.lng),
          'radius_m', case when pts.busy then 500 else 1000 end, 'count', pts.n,
          'locality', (select pl.locality from public.places as pl
            where pl.active and pl.kind <> 'locality' and extensions.st_dwithin(pl.location, pts.centre, 5000)
            order by extensions.st_distance(pl.location, pts.centre), pl.id limit 1))
        order by pts.first_seq, pts.kind)
      from pts), '[]');
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('kind', v.kind, 'point', jsonb_build_object('lat', v.lat, 'lng', v.lng),
        'locality', coalesce(v.place_locality, (select pl.locality from public.places as pl
          where pl.active and pl.kind <> 'locality' and extensions.st_dwithin(pl.location,
            extensions.st_setsrid(extensions.st_makepoint(v.lng::double precision, v.lat::double precision), 4326)::extensions.geography, 5000)
          order by extensions.st_distance(pl.location,
            extensions.st_setsrid(extensions.st_makepoint(v.lng::double precision, v.lat::double precision), 4326)::extensions.geography), pl.id
          limit 1)))
      order by v.seq)
    from (
      select ts.kind::text as kind, ts.seq, snap.locality as place_locality,
        case
          when p_mode = 'exact' then extensions.st_y(ts.point::extensions.geometry)::numeric
          when snap.location is not null then round(extensions.st_y(snap.location::extensions.geometry)::numeric, 5)
          else round(round(extensions.st_y(ts.point::extensions.geometry)::numeric / 0.0045) * 0.0045, 5)
        end as lat,
        case
          when p_mode = 'exact' then extensions.st_x(ts.point::extensions.geometry)::numeric
          when snap.location is not null then round(extensions.st_x(snap.location::extensions.geometry)::numeric, 5)
          else round(round(extensions.st_x(ts.point::extensions.geometry)::numeric / 0.0054) * 0.0054, 5)
        end as lng
      from public.trip_stops as ts
      left join lateral (
        select pl.location, pl.locality from public.places as pl
        where p_mode = 'snapped' and pl.active and pl.kind <> 'locality' and extensions.st_dwithin(pl.location, ts.point, 1000)
        order by extensions.st_distance(pl.location, ts.point), pl.id
        limit 1) as snap on true
      where ts.trip_id = p_trip_id and ts.kind in ('pickup', 'dropoff') and ts.status <> 'removed'
        and ts.point is not null) as v), '[]');
end;
$function$;

CREATE OR REPLACE FUNCTION svc.pin_context(p_campus_id uuid, p_pin_lat double precision, p_pin_lng double precision)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_campus public.campuses;
  v_pin extensions.geography;
  v_label text;
  v_area constant jsonb := private.setting('trip.pin_distance_km');
  v_radius constant double precision := (private.setting('pin.nearby_places_radius_m') #>> '{}')::double precision;
begin
  select * into v_campus from public.campuses as c where c.id = p_campus_id and c.active;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'campus_id')::text, hint = 'errors.not_found';
  end if;
  if p_pin_lat is null or p_pin_lng is null or not (p_pin_lat between -90 and 90)
    or not (p_pin_lng between -180 and 180) then
    perform private.invalid_input('pin', 'lat_lng');
  end if;
  v_pin := extensions.st_setsrid(extensions.st_makepoint(round(p_pin_lng::numeric, 5)::double precision,
    round(p_pin_lat::numeric, 5)::double precision), 4326)::extensions.geography;

  select pl.locality into v_label from public.places as pl
  where pl.active and pl.kind <> 'locality' and pl.campus_id is null and extensions.st_dwithin(pl.location, v_pin, 5000)
  order by extensions.st_distance(pl.location, v_pin), pl.id limit 1;
  if v_label is null then
    select pl.district into v_label from public.places as pl
    where pl.active and pl.kind <> 'locality' and pl.campus_id is null and extensions.st_dwithin(pl.location, v_pin, 20000)
    order by extensions.st_distance(pl.location, v_pin), pl.id limit 1;
  end if;

  return jsonb_build_object(
    'campus', jsonb_build_object(
      'point', jsonb_build_array(extensions.st_x(v_campus.location::extensions.geometry),
        extensions.st_y(v_campus.location::extensions.geometry)),
      'label', v_campus.short_name),
    'place_label', coalesce(v_label, 'Lebanon'),
    'settings', jsonb_build_object('max_snap_m', private.setting('route.max_snap_m')),
    'places', coalesce((
      select jsonb_agg(jsonb_build_object(
          'place_id', n.id,
          'name', n.name,
          'point', jsonb_build_array(extensions.st_x(n.location::extensions.geometry),
            extensions.st_y(n.location::extensions.geometry)),
          'distance_m', (round(n.d / 50) * 50)::integer)
        order by n.d, n.id)
      from (
        select pl.id, pl.name, pl.location, extensions.st_distance(pl.location, v_pin) as d
        from public.places as pl
        where pl.active and pl.kind in ('landmark', 'highway_exit', 'meeting_point')
          and extensions.st_dwithin(pl.location, v_pin, v_radius)
          and extensions.st_distance(pl.location, v_campus.location)
            between (v_area ->> 'min')::double precision * 1000 and (v_area ->> 'max')::double precision * 1000
        order by d, pl.id
        limit 3
      ) as n
    ), '[]'::jsonb));
end;
$function$;
revoke all on function svc.pin_context(uuid, double precision, double precision) from public, anon, authenticated;
grant execute on function svc.pin_context(uuid, double precision, double precision) to service_role;
comment on function svc.pin_context(uuid, double precision, double precision) is
  'B15, 03 §4.3, 04 §3.3.6: what a pin check reads: the campus end, the area''s label, route.max_snap_m and up to '
  'three nearby curated places.';

CREATE OR REPLACE FUNCTION svc.quote_context(p_campus_id uuid, p_pin_lat double precision, p_pin_lng double precision, p_departure_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_campus public.campuses;
  v_pin extensions.geography;
  v_day date;
  v_label text;
begin
  select * into v_campus from public.campuses as c where c.id = p_campus_id and c.active;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'campus_id')::text, hint = 'errors.not_found';
  end if;
  if p_pin_lat is null or p_pin_lng is null or not (p_pin_lat between -90 and 90)
    or not (p_pin_lng between -180 and 180) then
    perform private.invalid_input('pin', 'lat_lng');
  end if;
  if p_departure_at is null or not isfinite(p_departure_at) then
    perform private.invalid_input('departure_at', 'required');
  end if;
  v_pin := extensions.st_setsrid(extensions.st_makepoint(round(p_pin_lng::numeric, 5)::double precision,
    round(p_pin_lat::numeric, 5)::double precision), 4326)::extensions.geography;
  v_day := (p_departure_at at time zone 'Asia/Beirut')::date;

  select pl.locality into v_label from public.places as pl
  where pl.active and pl.kind <> 'locality' and pl.campus_id is null and extensions.st_dwithin(pl.location, v_pin, 5000)
  order by extensions.st_distance(pl.location, v_pin), pl.id limit 1;
  if v_label is null then
    select pl.district into v_label from public.places as pl
    where pl.active and pl.kind <> 'locality' and pl.campus_id is null and extensions.st_dwithin(pl.location, v_pin, 20000)
    order by extensions.st_distance(pl.location, v_pin), pl.id limit 1;
  end if;

  return jsonb_build_object(
    'campus', jsonb_build_object(
      'point', jsonb_build_array(extensions.st_x(v_campus.location::extensions.geometry),
        extensions.st_y(v_campus.location::extensions.geometry)),
      'label', v_campus.short_name),
    'home_label', coalesce(v_label, 'Lebanon'),
    'settings', jsonb_build_object(
      'tod_factors', private.setting('eta.tod_factors'),
      'slice_s', private.setting('eta.long_leg_slice_s'),
      'dwell_s', private.setting('trip.pickup_dwell_s'),
      'max_snap_m', private.setting('route.max_snap_m'),
      'min_distance_m', private.setting('route.min_distance_m'),
      'simplify_tolerance_m', private.setting('route.simplify_tolerance_m'),
      'dataset_version', private.setting('route.osrm_dataset_version')),
    'holidays', coalesce((
      select jsonb_agg(to_char(d.local_date, 'YYYY-MM-DD') order by d.local_date)
      from (select distinct h.local_date from public.holidays as h
        where h.campus_id is null and h.kind in ('public', 'usj') and h.local_date between v_day - 1 and v_day + 2) as d
    ), '[]'::jsonb));
end;
$function$;
revoke all on function svc.quote_context(uuid, double precision, double precision, timestamptz)
  from public, anon, authenticated;
grant execute on function svc.quote_context(uuid, double precision, double precision, timestamptz) to service_role;
comment on function svc.quote_context(uuid, double precision, double precision, timestamptz) is
  'B15, 03 §4.3: what a publish quote reads: the campus end, the settings, the holidays, the driver end''s label.';

CREATE OR REPLACE FUNCTION public.list_places(p_campus_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_campus extensions.geography;
  v_area constant jsonb := private.setting('trip.pin_distance_km');
  v_min_m constant double precision := (v_area ->> 'min')::double precision * 1000;
  v_max_m constant double precision := (v_area ->> 'max')::double precision * 1000;
begin
  perform private.assert_not_deleted((select auth.uid()));
  select c.location into v_campus from public.campuses as c where c.id = p_campus_id and c.active;
  if v_campus is null then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'kind', s.kind, 'locality', s.locality,
        'district', s.district, 'point', jsonb_build_object('lat', s.lat, 'lng', s.lng))
      order by s.name, s.id)
    from (
      select p.id, p.name, p.kind, p.locality, p.district,
        extensions.st_y(p.location::extensions.geometry) as lat, extensions.st_x(p.location::extensions.geometry) as lng
      from public.places as p
      where p.active
        and p.kind not in ('campus_gate', 'locality')
        and extensions.st_dwithin(p.location, v_campus, v_max_m)
        and extensions.st_distance(p.location, v_campus) >= v_min_m) as s
    where s.lng between 35.10 and 36.63 and s.lat between 33.05 and 34.70), '[]'::jsonb);
end;
$function$;
revoke all on function public.list_places(uuid) from public, anon, service_role;
grant execute on function public.list_places(uuid) to authenticated;
comment on function public.list_places(uuid) is
  'B27, 05 M17: the active places that can be a point for one active campus (no campus gate), by name.';

CREATE OR REPLACE FUNCTION public.admin_list_places(p_campus_id uuid DEFAULT NULL::uuid, p_kind place_kind DEFAULT NULL::place_kind)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_rows jsonb;
begin
  perform private.require_staff('moderator'); -- 06 §5.2: a live staff role, MFA and a recent SSO

  select coalesce(jsonb_agg(private.place_json(x.p, x.code) order by (x.p).name, (x.p).id), '[]'::jsonb)
  into v_rows
  from (
    select p, c.code
    from public.places as p
    left join public.campuses as c on c.id = p.campus_id
    where p.kind <> 'locality' and (p_campus_id is null or p.campus_id = p_campus_id) and (p_kind is null or p.kind = p_kind)
    order by p.name, p.id
    limit 500
  ) as x;

  return v_rows;
end;
$function$;
revoke all on function public.admin_list_places(uuid, public.place_kind) from public, anon, service_role;
grant execute on function public.admin_list_places(uuid, public.place_kind) to authenticated;
comment on function public.admin_list_places(uuid, public.place_kind) is
  'The places of the console (06 §9.7): closed ones too, for one campus and/or one kind, at most 500, with the form fields as GeoJSON and updated_at; moderator or admin with MFA; no member; not audited.';

CREATE OR REPLACE FUNCTION public.admin_upsert_place(p_place jsonb, p_expected_updated_at timestamp with time zone, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_allowed constant text[] := array['id', 'kind', 'campus_id', 'name', 'locality', 'district', 'location'];
  v_districts constant text[] := array['Beirut', 'Metn', 'Kesrouan', 'Baabda', 'Koura', 'Tripoli', 'Saida', 'Zahle', 'Other'];
  v_key text;
  v_old public.places;
  v_row public.places;
  v_kind public.place_kind;
  v_campus_id uuid;
  v_campus public.campuses;
  v_name text;
  v_locality text;
  v_district text;
  v_loc extensions.geography;
  v_dist double precision;
  v_diff jsonb := '{}'::jsonb;
  v_moved integer;
begin
  if jsonb_typeof(p_place) is distinct from 'object' then
    perform private.invalid_input('place', 'object');
  end if;
  for v_key in select jsonb_object_keys(p_place) loop
    if not (v_key = any (v_allowed)) then
      perform private.invalid_input('place', 'unknown_key');
    end if;
  end loop;

  if not (p_place ? 'id') then
    -- Create
    if p_expected_updated_at is not null then
      perform private.invalid_input('expected_updated_at', 'none_on_create');
    end if;
    if not (p_place ?& array['kind', 'name', 'locality', 'district', 'location']) then
      perform private.invalid_input('place', 'required_fields');
    end if;
    if jsonb_typeof(p_place -> 'kind') is distinct from 'string'
       or not (p_place ->> 'kind' = any (select e::text from unnest(enum_range(null::public.place_kind)) as e where e::text <> 'locality')) then
      perform private.invalid_input('kind', 'one_of_the_list');
    end if;
    v_kind := (p_place ->> 'kind')::public.place_kind;
    if v_kind = 'campus_gate' then
      if not (p_place ? 'campus_id') or jsonb_typeof(p_place -> 'campus_id') is distinct from 'string' then
        perform private.invalid_input('campus_id', 'required_for_gate');
      end if;
    elsif p_place ? 'campus_id' then
      perform private.invalid_input('campus_id', 'only_for_gate');
    end if;
  else
    -- Update
    if jsonb_typeof(p_place -> 'id') is distinct from 'string'
       or (p_place ->> 'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      perform private.invalid_input('id', 'uuid');
    end if;
    select * into v_old from public.places as p where p.id = (p_place ->> 'id')::uuid for update;
    if not found or v_old.kind = 'locality' then
      raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
    end if;
    if p_expected_updated_at is null then
      perform private.invalid_input('expected_updated_at', 'required');
    end if;
    if v_old.updated_at is distinct from p_expected_updated_at then
      raise exception using errcode = 'PT409', message = 'version_conflict',
        detail = json_build_object('updated_at', v_old.updated_at)::text, hint = 'errors.version_conflict';
    end if;
    if p_place ? 'kind' and p_place ->> 'kind' is distinct from v_old.kind::text then
      perform private.invalid_input('kind', 'immutable');
    end if;
    if p_place ? 'campus_id' and lower(p_place ->> 'campus_id') is distinct from v_old.campus_id::text then
      perform private.invalid_input('campus_id', 'immutable');
    end if;
    v_kind := v_old.kind;
  end if;

  if v_kind = 'campus_gate' then
    begin
      select * into v_campus from public.campuses as c
      where c.id = coalesce(v_old.campus_id, (p_place ->> 'campus_id')::uuid);
    exception when invalid_text_representation then
      perform private.invalid_input('campus_id', 'uuid');
    end;
    if not found then
      raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
    end if;
    v_campus_id := v_campus.id;
  end if;

  v_name := v_old.name; v_locality := v_old.locality; v_district := v_old.district; v_loc := v_old.location;
  if p_place ? 'name' then
    if jsonb_typeof(p_place -> 'name') is distinct from 'string' or char_length(p_place ->> 'name') < 3
       or p_place ->> 'name' <> btrim(p_place ->> 'name') or not private.is_clean_text(p_place ->> 'name', 120) then
      perform private.invalid_input('name', 'text_3_to_120');
    end if;
    v_name := p_place ->> 'name';
  end if;
  if p_place ? 'locality' then
    if jsonb_typeof(p_place -> 'locality') is distinct from 'string' or p_place ->> 'locality' <> btrim(p_place ->> 'locality')
       or not private.is_clean_text(p_place ->> 'locality', 120) then
      perform private.invalid_input('locality', 'text_1_to_120');
    end if;
    v_locality := p_place ->> 'locality';
  end if;
  if p_place ? 'district' then
    if jsonb_typeof(p_place -> 'district') is distinct from 'string' or not (p_place ->> 'district' = any (v_districts)) then
      perform private.invalid_input('district', 'one_of_the_list');
    end if;
    v_district := p_place ->> 'district';
  end if;
  if p_place ? 'location' then
    v_loc := private.campus_point(p_place -> 'location');
  end if;
  if v_kind = 'campus_gate'
     and (v_old.id is null or not extensions.st_equals(v_loc::extensions.geometry, v_old.location::extensions.geometry)) then
    v_dist := extensions.st_distance(v_loc, v_campus.location);
    if v_dist > 1000 then
      raise exception using errcode = 'PT400', message = 'gate_too_far',
        detail = json_build_object('distance_m', round(v_dist)::integer, 'max_m', 1000)::text, hint = 'errors.gate_too_far';
    end if;
  end if;

  if v_old.id is null then
    insert into public.places (name, kind, location, locality, district, campus_id)
    values (v_name, v_kind, v_loc, v_locality, v_district, v_campus_id)
    returning * into v_row;
    v_diff := jsonb_build_object('name', jsonb_build_array(null, private.campus_diff_value(to_jsonb(v_name))),
      'kind', jsonb_build_array(null, v_kind), 'locality', jsonb_build_array(null, private.campus_diff_value(to_jsonb(v_locality))),
      'district', jsonb_build_array(null, v_district));
    if v_campus_id is not null then
      v_diff := v_diff || jsonb_build_object('campus', jsonb_build_array(null, v_campus.code));
    end if;
    perform private.audit(v_actor, 'place.create', 'place', v_row.id::text, v_diff, v_reason);
    return private.place_json(v_row, v_campus.code);
  end if;

  if v_name is distinct from v_old.name then
    v_diff := v_diff || jsonb_build_object('name', jsonb_build_array(
      private.campus_diff_value(to_jsonb(v_old.name)), private.campus_diff_value(to_jsonb(v_name))));
  end if;
  if v_locality is distinct from v_old.locality then
    v_diff := v_diff || jsonb_build_object('locality', jsonb_build_array(
      private.campus_diff_value(to_jsonb(v_old.locality)), private.campus_diff_value(to_jsonb(v_locality))));
  end if;
  if v_district is distinct from v_old.district then
    v_diff := v_diff || jsonb_build_object('district', jsonb_build_array(v_old.district, v_district));
  end if;
  if not extensions.st_equals(v_loc::extensions.geometry, v_old.location::extensions.geometry) then
    v_moved := round(extensions.st_distance(v_old.location, v_loc))::integer;
    v_diff := v_diff || jsonb_build_object('moved_m', jsonb_build_array(null, v_moved));
  end if;
  if v_diff = '{}'::jsonb then
    perform private.invalid_input('place', 'no_change');
  end if;

  update public.places as p
  set name = v_name, locality = v_locality, district = v_district, location = v_loc
  where p.id = v_old.id
  returning * into v_row;
  perform private.audit(v_actor, 'place.update', 'place', v_row.id::text, v_diff, v_reason);
  return private.place_json(v_row, (select c.code from public.campuses as c where c.id = v_row.campus_id));
end;
$function$;
revoke all on function public.admin_upsert_place(jsonb, timestamptz, text) from public, anon, service_role;
grant execute on function public.admin_upsert_place(jsonb, timestamptz, text) to authenticated;
comment on function public.admin_upsert_place(jsonb, timestamptz, text) is
  'Saves a place (06 §9.7 Places): admin with MFA and a reason of 10-500 characters; create or update the keys given with the updated_at it read (version_conflict); a campus_gate within 1000 m of its campus point (gate_too_far); kind and campus fixed after create; one place.create or place.update audit row, without a coordinate.';

CREATE OR REPLACE FUNCTION public.admin_set_place_active(p_place_id uuid, p_active boolean, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_old public.places;
  v_row public.places;
begin
  if p_active is null then
    perform private.invalid_input('active', 'boolean');
  end if;
  select * into v_old from public.places as p where p.id = p_place_id for update;
  if not found or v_old.kind = 'locality' then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;
  if v_old.active = p_active then
    perform private.invalid_input('active', 'no_change');
  end if;
  update public.places as p set active = p_active where p.id = v_old.id returning * into v_row;
  perform private.audit(v_actor, case when p_active then 'place.activate' else 'place.deactivate' end, 'place',
    v_row.id::text, jsonb_build_object('active', jsonb_build_array(v_old.active, p_active)), v_reason);
  return private.place_json(v_row, (select c.code from public.campuses as c where c.id = v_row.campus_id));
end;
$function$;
revoke all on function public.admin_set_place_active(uuid, boolean, text) from public, anon, service_role;
grant execute on function public.admin_set_place_active(uuid, boolean, text) to authenticated;
comment on function public.admin_set_place_active(uuid, boolean, text) is
  'Opens or closes a place (06 §9.7 Places): admin with MFA and a reason of 10-500 characters; never deletes; one place.activate or place.deactivate audit row.';

-- One spelling for a name and for what a member types: accents and case folded (search_key), and hyphens,
-- apostrophes and runs of spaces read as one space ("Ain el Remmaneh" finds "Aïn el-Remmaneh").
create function private.place_key(a text, b text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select btrim(regexp_replace(private.search_key(a, b), '[-''’ ]+', ' ', 'g'))
$$;
revoke all on function private.place_key(text, text) from public, anon, authenticated, service_role;
create index places_place_key_idx on public.places using gin (private.place_key(name, locality) extensions.gin_trgm_ops);

create function public.search_places(p_query text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_key text;
  v_like text;
  v_ids uuid[];
  -- First words that many places share. A close spelling is judged on what follows them.
  v_common constant text := '^((beit|deir|dayr|ain|kfar|el|al|ed|er|es|ech) )+';
  v_core text;
  v_joined text;
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('place_search') then
    perform private.invalid_input('place_search', 'not_available');
  end if;
  if p_query is null or char_length(btrim(p_query)) not between 2 and 60 or not private.is_clean_text(p_query, 60) then
    perform private.invalid_input('query', '2_to_60_characters');
  end if;
  perform private.rl_hit('search_places', v_uid::text, 60, interval '1 minute');
  v_key := private.place_key(p_query, '');
  -- Checked again once folded: two accents on their own fold to nothing, which would match every place.
  if char_length(v_key) < 2 then
    perform private.invalid_input('query', '2_to_60_characters');
  end if;
  -- A % or _ typed by the member is a letter to find, not a wildcard.
  v_like := '%' || replace(replace(replace(v_key, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  -- Names that hold the words: those that start with them first, then the shorter.
  v_ids := array(
    select p.id from public.places as p
    where private.place_key(p.name, p.locality) like v_like
      and p.active and p.kind <> 'campus_gate'
      and extensions.st_x(p.location::extensions.geometry) between 35.10 and 36.63
      and extensions.st_y(p.location::extensions.geometry) between 33.05 and 34.70
    order by private.place_key(p.name, '') like substr(v_like, 2) desc, char_length(p.name), p.name, p.id
    limit 8);
  -- Only when no name or area does: a common other spelling of a name ("Jouniyeh", "Ashrafieh"). Names are compared
  -- whole and without their shared first words, so "Deir el Harf" does not offer "Deir el Qamar"; and with every
  -- space taken out, at a stricter score, for a name typed in one word ("beitmery", "deirelqamar").
  if cardinality(v_ids) = 0 and char_length(v_key) >= 5 then
    v_core := regexp_replace(v_key, v_common, '');
    v_joined := replace(v_key, ' ', '');
    v_ids := array(
      select p.id from public.places as p,
        lateral (select
          extensions.similarity(v_core, regexp_replace(private.place_key(p.name, ''), v_common, '')) as core,
          extensions.similarity(v_joined, replace(private.place_key(p.name, ''), ' ', '')) as joined) as s
      where (s.core >= 0.4 or s.joined >= 0.5)
        and p.active and p.kind <> 'campus_gate'
        and extensions.st_x(p.location::extensions.geometry) between 35.10 and 36.63
        and extensions.st_y(p.location::extensions.geometry) between 33.05 and 34.70
      order by greatest(s.core, s.joined) desc,
        extensions.similarity(v_key, private.place_key(p.name, '')) desc, char_length(p.name), p.name, p.id
      limit 8);
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'kind', p.kind, 'locality', p.locality,
        'district', p.district,
        'point', jsonb_build_object('lat', extensions.st_y(p.location::extensions.geometry),
          'lng', extensions.st_x(p.location::extensions.geometry))) order by f.place)
    from unnest(v_ids) with ordinality as f (id, place)
    join public.places as p on p.id = f.id), '[]'::jsonb);
end;
$$;
revoke all on function public.search_places(text) from public, anon, service_role;
grant execute on function public.search_places(text) to authenticated;
comment on function public.search_places(text) is
  'B94, 05 M17: at most 8 named places matching 2 to 60 characters (accents and case folded), never a campus gate; behind features.place_search; 60 a minute.';
