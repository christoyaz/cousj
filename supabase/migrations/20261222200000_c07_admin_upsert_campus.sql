-- C07 part 2 (design 06 §9.7, §10, §5.6; 02 §6.2.1; 08 §13): the one write to the campuses table, from the console.
-- admin_upsert_campus(p_campus, p_expected_updated_at, p_reason): an admin (MFA, recent SSO) creates a campus, closed, or
-- saves the fields of one, with a reason of 10 to 500 characters and one campus.create / campus.update audit row.
--   * campuses.updated_at (new, kept by the touch trigger as places' is) is the stale-save check: an update must pass
--     the updated_at it read, else version_conflict. A create passes null.
--   * p_campus is a partial object: only the keys present change (a form posts back only what the admin changed, since
--     the point and the outline are returned to 5 decimals). Keys: id (an update), code (create only, it never changes),
--     name 3-120, short_name 2-40, aliases (up to 5, each 2-40), address (1-200), location (GeoJSON Point inside the
--     Lebanon box, kept to 5 decimals), geofence (null, or a GeoJSON Polygon of up to 200 vertices inside the box that
--     covers the reference point; null = the fallback circle), active, sort. All text is clean text (02 §1.2).
--   * Closing (active true -> false) is refused with last_active_campus when it would leave none open, and with
--     campus_in_use (detail: count, trips, series, pins) while the campus has a trip that has not ended (any status but
--     cancelled, lapsed or completed), an active series or an open live pin. Both are 409.
--     Known limit: publish_trip and the pin call read campuses.active without a lock, so a trip written in the same
--     instant as a close can land on the closed campus; it then runs as any trip of a closed campus does (06 §9.7).
--     Opening, or closing a campus with none of these, always works. A closing locks every active campus first, so two admins
--     cannot close the last two at once.
--     (Text is kept as typed but may not start or end with a space. The 200 vertices count the closing point of the ring.)
--   * The audit diff is {field: [before, after]} for the changed fields only. The database refuses a diff that holds a
--     coordinate (private.diff_ok, 08 §13.4; 06 §5.6 would allow a campus's), so a move of the reference point is logged
--     as reference_point_moved_m [null, metres] and the outline as outline [before, after] in {outline, fallback,
--     edited, cleared, set}. The "MOVE" typed confirmation for a move over 500 m is the page's (06 §9.7).
-- The places calls (gates) and their gate_too_far follow in their own part. admin_list_campuses is re-created to carry
-- updated_at through the same row builder, so the form posts back what it read.
-- The audit catalogue is replaced whole, as every step does: main's list (20261222040000) plus the two campus actions.
-- Decided by Claude: a new campus needs code, name, short_name, address and location; a save that changes nothing is
-- invalid_input (no_change), as the settings save; a campus that is closed while a trip is under way is refused.

alter table public.campuses add column updated_at timestamptz not null default now();
create trigger campuses_touch before update on public.campuses
  for each row execute function private.touch_updated_at();

create or replace function private.audit_catalogue() returns jsonb
language sql immutable set search_path = ''
as $$
  select '{
    "role.grant": {"fields": ["role"], "reason": true},
    "role.revoke": {"fields": ["role"], "reason": true},
    "role.bootstrap": {"fields": ["role"], "reason": true},
    "consent.grant": {"fields": ["purpose"], "reason": false},
    "consent.withdraw": {"fields": ["purpose"], "reason": false},
    "trip.publish": {"fields": ["campus_id", "direction"], "reason": false},
    "trip.edit": {"fields": ["edit_seq", "changed"], "reason": false},
    "booking.create": {"fields": ["trip_id"], "reason": false},
    "report.create": {"fields": ["target_kind"], "reason": false},
    "block.system_cancel": {"fields": ["trip_id", "booking_id"], "reason": false},
    "console.access_denied": {"fields": ["cause"], "reason": false},
    "console.session_start": {"fields": [], "reason": false},
    "user.search": {"fields": ["mode", "query_length", "result_ids"], "reason": false},
    "user.view": {"fields": [], "reason": false},
    "dispute.view": {"fields": ["subject"], "reason": false},
    "dispute.resolve": {"fields": ["subject", "decision", "booking_status"], "reason": true},
    "report.view": {"fields": [], "reason": false},
    "report.assign": {"fields": ["status", "assigned_to"], "reason": false},
    "report.dismiss": {"fields": ["status"], "reason": true},
    "report.escalate": {"fields": ["status"], "reason": true},
    "report.reopen": {"fields": ["status"], "reason": true},
    "moderation.warn": {"fields": ["suggested", "reports"], "reason": true},
    "moderation.suspend": {"fields": ["suggested", "ends_at", "trips_cancelled", "bookings_cancelled", "reports"],
      "reason": true},
    "moderation.ban": {"fields": ["suggested", "trips_cancelled", "bookings_cancelled", "reports"], "reason": true},
    "moderation.lift": {"fields": ["lifts_action_id"], "reason": true},
    "settings.update": {"fields": ["key", "old", "new", "version"], "reason": true},
    "export.requested": {"fields": [], "reason": false},
    "campus.create": {"fields": ["code", "name", "short_name", "aliases", "address", "active", "sort",
      "reference_point_moved_m", "outline"], "reason": true},
    "campus.update": {"fields": ["code", "name", "short_name", "aliases", "address", "active", "sort",
      "reference_point_moved_m", "outline"], "reason": true}
  }'::jsonb
$$;

-- The form's fields of one campus, GeoJSON for the point and the outline (5 decimals), as the list returns them.
create function private.campus_json(c public.campuses) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id, 'code', c.code, 'name', c.name, 'short_name', c.short_name, 'aliases', to_jsonb(c.aliases),
    'address', c.address,
    'location', extensions.st_asgeojson(c.location::extensions.geometry, 5)::jsonb,
    'geofence', case when c.geofence is null then null
                     else extensions.st_asgeojson(c.geofence::extensions.geometry, 5)::jsonb end,
    'geofence_kind', case when c.geofence is null then 'fallback' else 'outline' end,
    'active', c.active, 'sort', c.sort, 'updated_at', c.updated_at)
$$;
revoke all on function private.campus_json(public.campuses) from public, anon, authenticated, service_role;

create or replace function public.admin_list_campuses() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_now constant timestamptz := now();
  v_rows jsonb;
begin
  perform private.require_staff('moderator'); -- 06 §5.2: a live staff role, MFA and a recent SSO

  select coalesce(jsonb_agg(private.campus_json(c) || jsonb_build_object(
      'trips_next_7d', x.trips, 'active_series', x.series, 'open_pins', x.pins, 'active_gates', x.gates)
    order by c.sort, c.code), '[]'::jsonb)
  into v_rows
  from public.campuses as c
  cross join lateral (
    select
      (select count(*) from public.trips as t
        where t.campus_id = c.id and t.status not in ('cancelled', 'lapsed')
          and t.departure_at >= v_now and t.departure_at < v_now + pg_catalog.make_interval(hours => 168)) as trips,
      (select count(*) from public.trip_series as s where s.campus_id = c.id and s.status = 'active') as series,
      (select count(*) from public.passenger_requests as p
        where p.campus_id = c.id and p.status = 'open' and p.expires_at > v_now) as pins,
      (select count(*) from public.places as g
        where g.campus_id = c.id and g.kind = 'campus_gate' and g.active) as gates
  ) as x;

  return v_rows;
end;
$$;
revoke all on function public.admin_list_campuses() from public, anon, service_role;
grant execute on function public.admin_list_campuses() to authenticated;
comment on function public.admin_list_campuses() is
  'Every campus for the console (06 §9.7): the form fields as GeoJSON, updated_at for the stale-save check, and the counts of trips in the next 7 days, active series, open pins and active gates; moderator or admin with MFA; not audited.';

-- A GeoJSON Point as a geography point, 5 decimals, inside the Lebanon box (06 §9.7); invalid_input otherwise.
create function private.campus_point(p_geojson jsonb) returns extensions.geography
language plpgsql stable set search_path = ''
as $$
declare
  v_lng numeric;
  v_lat numeric;
begin
  if jsonb_typeof(p_geojson) is distinct from 'object' or p_geojson ->> 'type' is distinct from 'Point'
     or jsonb_typeof(p_geojson -> 'coordinates') is distinct from 'array'
     or jsonb_array_length(p_geojson -> 'coordinates') <> 2
     or jsonb_typeof(p_geojson -> 'coordinates' -> 0) is distinct from 'number'
     or jsonb_typeof(p_geojson -> 'coordinates' -> 1) is distinct from 'number' then
    perform private.invalid_input('location', 'point');
  end if;
  v_lng := round((p_geojson #>> '{coordinates,0}')::numeric, 5);
  v_lat := round((p_geojson #>> '{coordinates,1}')::numeric, 5);
  if v_lng not between 35.10 and 36.63 or v_lat not between 33.05 and 34.70 then
    perform private.invalid_input('location', 'lebanon_box');
  end if;
  return extensions.st_setsrid(extensions.st_makepoint(v_lng::float8, v_lat::float8), 4326)::extensions.geography;
end;
$$;
revoke all on function private.campus_point(jsonb) from public, anon, authenticated, service_role;

-- A GeoJSON Polygon as a geography polygon: valid, up to 200 vertices, every vertex in the Lebanon box, coordinates
-- snapped to 5 decimals; invalid_input otherwise. Whether it covers the reference point is the caller's check.
create function private.campus_outline(p_geojson jsonb) returns extensions.geography
language plpgsql stable set search_path = ''
as $$
declare
  v_geom extensions.geometry;
begin
  if jsonb_typeof(p_geojson) is distinct from 'object' or p_geojson ->> 'type' is distinct from 'Polygon' then
    perform private.invalid_input('geofence', 'polygon');
  end if;
  begin
    v_geom := extensions.st_snaptogrid(
      extensions.st_force2d(extensions.st_setsrid(extensions.st_geomfromgeojson(p_geojson::text), 4326)), 0.00001);
  exception when others then
    perform private.invalid_input('geofence', 'polygon');
  end;
  if extensions.st_geometrytype(v_geom) is distinct from 'ST_Polygon' or extensions.st_isempty(v_geom)
     or not extensions.st_isvalid(v_geom) then
    perform private.invalid_input('geofence', 'polygon');
  end if;
  if extensions.st_npoints(v_geom) > 200 then
    perform private.invalid_input('geofence', 'at_most_200_vertices');
  end if;
  if extensions.st_xmin(v_geom) < 35.10 or extensions.st_xmax(v_geom) > 36.63
     or extensions.st_ymin(v_geom) < 33.05 or extensions.st_ymax(v_geom) > 34.70 then
    perform private.invalid_input('geofence', 'lebanon_box');
  end if;
  return v_geom::extensions.geography;
end;
$$;
revoke all on function private.campus_outline(jsonb) from public, anon, authenticated, service_role;

-- 08 §13.4: an audit diff holds no phone-like digit run, e-mail or coordinate (private.diff_ok), and a Lebanese postcode
-- ("Beyrouth 1107 2180") is eight digits: such a value is logged as "withheld", as admin_update_settings does.
create function private.campus_diff_value(p_value jsonb) returns jsonb
language sql immutable set search_path = ''
as $$
  select case when p_value is null or private.diff_ok(jsonb_build_object('v', p_value)) then p_value
              else '"withheld"'::jsonb end
$$;
revoke all on function private.campus_diff_value(jsonb) from public, anon, authenticated, service_role;

create function public.admin_upsert_campus(p_campus jsonb, p_expected_updated_at timestamptz, p_reason text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_now constant timestamptz := now();
  v_allowed constant text[] := array['id', 'code', 'name', 'short_name', 'aliases', 'address', 'location', 'geofence',
    'active', 'sort'];
  v_key text;
  v_create boolean;
  v_old public.campuses;
  v_code text;
  v_name text;
  v_short text;
  v_aliases text[];
  v_address text;
  v_loc extensions.geography;
  v_geo extensions.geography;
  v_active boolean;
  v_sort smallint;
  v_row public.campuses;
  v_diff jsonb := '{}'::jsonb;
  v_moved integer;
  v_trips bigint;
  v_series bigint;
  v_pins bigint;
  v_text text;
begin
  if jsonb_typeof(p_campus) is distinct from 'object' then
    perform private.invalid_input('campus', 'object');
  end if;
  for v_key in select jsonb_object_keys(p_campus) loop
    if not (v_key = any (v_allowed)) then
      perform private.invalid_input('campus', 'unknown_key');
    end if;
  end loop;
  v_create := not (p_campus ? 'id');
  -- A closing locks every active campus first (in id order), so two closings cannot both see another open campus; a save
  -- that closes nothing takes only its own row, which keeps it out of the way of the jobs that write trips.
  if p_campus -> 'active' = 'false'::jsonb then
    perform 1 from public.campuses as c where c.active order by c.id for update;
  end if;

  if v_create then
    if p_expected_updated_at is not null then
      perform private.invalid_input('expected_updated_at', 'none_on_create');
    end if;
    if not (p_campus ?& array['code', 'name', 'short_name', 'address', 'location']) then
      perform private.invalid_input('campus', 'required_fields');
    end if;
    if p_campus ? 'active' and p_campus -> 'active' is distinct from 'false'::jsonb then
      perform private.invalid_input('active', 'closed_on_create');
    end if;
    v_code := null; v_name := null; v_short := null; v_address := null; v_aliases := '{}'; v_loc := null;
    v_geo := null; v_active := false; v_sort := 0;
  else
    if jsonb_typeof(p_campus -> 'id') is distinct from 'string'
       or (p_campus ->> 'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      perform private.invalid_input('id', 'uuid');
    end if;
    select * into v_old from public.campuses as c where c.id = (p_campus ->> 'id')::uuid for update;
    if not found then
      raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
    end if;
    if p_expected_updated_at is null then
      perform private.invalid_input('expected_updated_at', 'required');
    end if;
    if v_old.updated_at is distinct from p_expected_updated_at then
      raise exception using errcode = 'PT409', message = 'version_conflict',
        detail = json_build_object('updated_at', v_old.updated_at)::text, hint = 'errors.version_conflict';
    end if;
    if p_campus ? 'code' and p_campus ->> 'code' is distinct from v_old.code then
      perform private.invalid_input('code', 'immutable');
    end if;
    v_code := v_old.code; v_name := v_old.name; v_short := v_old.short_name; v_address := v_old.address;
    v_aliases := v_old.aliases; v_loc := v_old.location; v_geo := v_old.geofence; v_active := v_old.active;
    v_sort := v_old.sort;
  end if;

  if v_create then
    if jsonb_typeof(p_campus -> 'code') is distinct from 'string' or (p_campus ->> 'code') !~ '^[A-Z]{2,6}(-[A-Z]{2,4})?$' then
      perform private.invalid_input('code', 'format');
    end if;
    if exists (select 1 from public.campuses as c where c.code = p_campus ->> 'code') then
      perform private.invalid_input('code', 'duplicate');
    end if;
    v_code := p_campus ->> 'code';
  end if;
  if p_campus ? 'name' then
    if jsonb_typeof(p_campus -> 'name') is distinct from 'string' or char_length(p_campus ->> 'name') < 3
       or p_campus ->> 'name' <> btrim(p_campus ->> 'name') or not private.is_clean_text(p_campus ->> 'name', 120) then
      perform private.invalid_input('name', 'text_3_to_120');
    end if;
    v_name := p_campus ->> 'name';
  end if;
  if p_campus ? 'short_name' then
    if jsonb_typeof(p_campus -> 'short_name') is distinct from 'string' or char_length(p_campus ->> 'short_name') < 2
       or p_campus ->> 'short_name' <> btrim(p_campus ->> 'short_name') or not private.is_clean_text(p_campus ->> 'short_name', 40) then
      perform private.invalid_input('short_name', 'text_2_to_40');
    end if;
    v_short := p_campus ->> 'short_name';
  end if;
  if p_campus ? 'address' then
    if jsonb_typeof(p_campus -> 'address') is distinct from 'string' or p_campus ->> 'address' <> btrim(p_campus ->> 'address') or not private.is_clean_text(p_campus ->> 'address', 200) then
      perform private.invalid_input('address', 'text_1_to_200');
    end if;
    v_address := p_campus ->> 'address';
  end if;
  if p_campus ? 'aliases' then
    if jsonb_typeof(p_campus -> 'aliases') is distinct from 'array' or jsonb_array_length(p_campus -> 'aliases') > 5 then
      perform private.invalid_input('aliases', 'at_most_5');
    end if;
    v_aliases := '{}';
    for v_text in select e #>> '{}' from jsonb_array_elements(p_campus -> 'aliases') as e
      where jsonb_typeof(e) = 'string' loop
      if char_length(v_text) < 2 or v_text <> btrim(v_text) or not private.is_clean_text(v_text, 40) then
        perform private.invalid_input('aliases', 'text_2_to_40');
      end if;
      v_aliases := v_aliases || v_text;
    end loop;
    if cardinality(v_aliases) <> jsonb_array_length(p_campus -> 'aliases') then
      perform private.invalid_input('aliases', 'text_2_to_40');
    end if;
  end if;
  if p_campus ? 'location' then
    v_loc := private.campus_point(p_campus -> 'location');
  end if;
  if p_campus ? 'geofence' then
    v_geo := case when jsonb_typeof(p_campus -> 'geofence') = 'null' then null
                  else private.campus_outline(p_campus -> 'geofence') end;
  end if;
  if v_geo is not null and not extensions.st_covers(v_geo::extensions.geometry, v_loc::extensions.geometry) then
    perform private.invalid_input('geofence', 'covers_reference_point');
  end if;
  if p_campus ? 'active' then
    if jsonb_typeof(p_campus -> 'active') is distinct from 'boolean' then
      perform private.invalid_input('active', 'boolean');
    end if;
    v_active := (p_campus ->> 'active')::boolean;
  end if;
  if p_campus ? 'sort' then
    if jsonb_typeof(p_campus -> 'sort') is distinct from 'number' or (p_campus ->> 'sort') !~ '^[0-9]{1,5}$'
       or (p_campus ->> 'sort')::integer > 32767 then
      perform private.invalid_input('sort', 'integer_0_to_32767');
    end if;
    v_sort := (p_campus ->> 'sort')::smallint;
  end if;

  if v_create then
    insert into public.campuses (code, name, short_name, aliases, address, location, geofence, active, sort)
    values (v_code, v_name, v_short, v_aliases, v_address, v_loc, v_geo, false, v_sort)
    returning * into v_row;
    v_diff := jsonb_build_object('code', jsonb_build_array(null, v_code), 'name', jsonb_build_array(null, private.campus_diff_value(to_jsonb(v_name))),
      'short_name', jsonb_build_array(null, private.campus_diff_value(to_jsonb(v_short))),
      'aliases', jsonb_build_array(null, private.campus_diff_value(to_jsonb(v_aliases))),
      'address', jsonb_build_array(null, private.campus_diff_value(to_jsonb(v_address))), 'active', jsonb_build_array(null, false),
      'sort', jsonb_build_array(null, v_sort),
      'outline', jsonb_build_array(null, case when v_geo is null then 'fallback' else 'outline' end));
    perform private.audit(v_actor, 'campus.create', 'campus', v_row.id::text, v_diff, v_reason);
    return private.campus_json(v_row);
  end if;

  if v_old.active and not v_active then
    if not exists (select 1 from public.campuses as c where c.active and c.id <> v_old.id) then
      raise exception using errcode = 'PT409', message = 'last_active_campus', hint = 'errors.last_active_campus';
    end if;
    select count(*) into v_trips from public.trips as t
      where t.campus_id = v_old.id and t.status not in ('cancelled', 'lapsed', 'completed');
    select count(*) into v_series from public.trip_series as s where s.campus_id = v_old.id and s.status = 'active';
    select count(*) into v_pins from public.passenger_requests as p
      where p.campus_id = v_old.id and p.status = 'open' and p.expires_at > v_now;
    if v_trips + v_series + v_pins > 0 then
      raise exception using errcode = 'PT409', message = 'campus_in_use',
        detail = json_build_object('count', v_trips + v_series + v_pins, 'trips', v_trips, 'series', v_series,
          'pins', v_pins)::text, hint = 'errors.campus_in_use';
    end if;
  end if;

  if v_name is distinct from v_old.name then v_diff := v_diff || jsonb_build_object('name', jsonb_build_array(
      private.campus_diff_value(to_jsonb(v_old.name)), private.campus_diff_value(to_jsonb(v_name)))); end if;
  if v_short is distinct from v_old.short_name then
    v_diff := v_diff || jsonb_build_object('short_name', jsonb_build_array(
      private.campus_diff_value(to_jsonb(v_old.short_name)), private.campus_diff_value(to_jsonb(v_short))));
  end if;
  if v_aliases is distinct from v_old.aliases then
    v_diff := v_diff || jsonb_build_object('aliases', jsonb_build_array(
      private.campus_diff_value(to_jsonb(v_old.aliases)), private.campus_diff_value(to_jsonb(v_aliases))));
  end if;
  if v_address is distinct from v_old.address then
    v_diff := v_diff || jsonb_build_object('address', jsonb_build_array(
      private.campus_diff_value(to_jsonb(v_old.address)), private.campus_diff_value(to_jsonb(v_address))));
  end if;
  if v_active is distinct from v_old.active then
    v_diff := v_diff || jsonb_build_object('active', jsonb_build_array(v_old.active, v_active));
  end if;
  if v_sort is distinct from v_old.sort then
    v_diff := v_diff || jsonb_build_object('sort', jsonb_build_array(v_old.sort, v_sort));
  end if;
  if not extensions.st_equals(v_loc::extensions.geometry, v_old.location::extensions.geometry) then
    v_moved := round(extensions.st_distance(v_old.location, v_loc))::integer;
    v_diff := v_diff || jsonb_build_object('reference_point_moved_m', jsonb_build_array(null, v_moved));
  end if;
  if v_geo is distinct from v_old.geofence
     and not (v_geo is not null and v_old.geofence is not null
              and extensions.st_equals(v_geo::extensions.geometry, v_old.geofence::extensions.geometry)) then
    v_diff := v_diff || jsonb_build_object('outline', jsonb_build_array(
      case when v_old.geofence is null then 'fallback' else 'outline' end,
      case when v_geo is null then 'cleared' when v_old.geofence is null then 'set' else 'edited' end));
  end if;
  if v_diff = '{}'::jsonb then
    perform private.invalid_input('campus', 'no_change');
  end if;

  update public.campuses as c
  set name = v_name, short_name = v_short, aliases = v_aliases, address = v_address, location = v_loc,
      geofence = v_geo, active = v_active, sort = v_sort
  where c.id = v_old.id
  returning * into v_row;
  perform private.audit(v_actor, 'campus.update', 'campus', v_row.id::text, v_diff, v_reason);
  return private.campus_json(v_row);
end;
$$;
revoke all on function public.admin_upsert_campus(jsonb, timestamptz, text) from public, anon, service_role;
grant execute on function public.admin_upsert_campus(jsonb, timestamptz, text) to authenticated;
comment on function public.admin_upsert_campus(jsonb, timestamptz, text) is
  'Saves a campus (06 §9.7): admin with MFA and a 10-500 character reason; create (closed) or update the keys given, with the updated_at it read (version_conflict); the text, point (Lebanon box, 5 decimals) and outline (valid, 200 vertices, covers the point) rules; closing refuses last_active_campus and campus_in_use; one campus.create or campus.update audit row, without a coordinate.';
