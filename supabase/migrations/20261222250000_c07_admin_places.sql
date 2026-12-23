-- C07 part 3 (design 06 §9.7 "Places", §10, §5.6; 02 §6.2.2; 08 §13): the places calls of the console, the gates tab of the
-- Campuses page. places has no client DML; every change is one of these admin calls.
--   * admin_list_places(p_campus_id, p_kind): a moderator or an admin reads places (closed ones too) with the form fields,
--     for one campus, for one kind, or both; at most 500 rows; no member in the answer; not audited.
--   * admin_upsert_place(p_place, p_expected_updated_at, p_reason): admin only, with MFA and a reason of 10 to 500
--     characters. A partial object like admin_upsert_campus's: keys id (an update), kind (create only), campus_id (create
--     only, required for a campus_gate and refused for any other kind), name 3-120, locality 1-120, district (02 §6.2.2's
--     list), location (a GeoJSON Point in the Lebanon box, 5 decimals). An update passes the updated_at it read
--     (version_conflict). A campus_gate must lie within 1000 m of its campus point: gate_too_far (400, detail distance_m and
--     max_m), on create and when the gate's point changes (a point posted back unchanged is not checked again). New places are active; active is changed only by admin_set_place_active,
--     which never deletes. place.create / place.update audit rows hold {field: [before, after]} for the changed fields; a
--     value the audit diff refuses (private.diff_ok) is logged as "withheld", a move as moved_m (metres), the campus as
--     its code, never a coordinate (08 §13.4).
--   * admin_set_place_active(p_place_id, p_active, p_reason): admin only; place.activate or place.deactivate.
-- Deactivating a gate used by future stops needs no check: trip stops keep their own copy of the point and no foreign
-- key references places (06 §9.7's count to show first is zero by construction; the read helpers that label a stop read
-- active places live, so moving or closing a place can change a label shown for an existing trip, never a stored point).
-- The audit catalogue is replaced whole, as every step does: main's list (20261222200000) plus the four place actions.
-- Decided by Claude: all four kinds can be saved (the page uses campus_gate now, the landmark tab comes with X7); kind and
-- campus never change after create; a save that changes nothing is invalid_input (no_change).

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
      "reference_point_moved_m", "outline"], "reason": true},
    "place.create": {"fields": ["name", "kind", "locality", "district", "campus"], "reason": true},
    "place.update": {"fields": ["name", "locality", "district", "moved_m"], "reason": true},
    "place.activate": {"fields": ["active"], "reason": true},
    "place.deactivate": {"fields": ["active"], "reason": true}
  }'::jsonb
$$;

create function private.place_json(p public.places, p_campus_code text) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'kind', p.kind, 'locality', p.locality, 'district', p.district,
    'location', extensions.st_asgeojson(p.location::extensions.geometry, 5)::jsonb,
    'campus_id', p.campus_id, 'campus_code', p_campus_code, 'active', p.active, 'updated_at', p.updated_at)
$$;
revoke all on function private.place_json(public.places, text) from public, anon, authenticated, service_role;

create function public.admin_list_places(p_campus_id uuid default null, p_kind public.place_kind default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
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
    where (p_campus_id is null or p.campus_id = p_campus_id) and (p_kind is null or p.kind = p_kind)
    order by p.name, p.id
    limit 500
  ) as x;

  return v_rows;
end;
$$;
revoke all on function public.admin_list_places(uuid, public.place_kind) from public, anon, service_role;
grant execute on function public.admin_list_places(uuid, public.place_kind) to authenticated;
comment on function public.admin_list_places(uuid, public.place_kind) is
  'The places of the console (06 §9.7): closed ones too, for one campus and/or one kind, at most 500, with the form fields as GeoJSON and updated_at; moderator or admin with MFA; no member; not audited.';

create function public.admin_upsert_place(p_place jsonb, p_expected_updated_at timestamptz, p_reason text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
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
       or not (p_place ->> 'kind' = any (select e::text from unnest(enum_range(null::public.place_kind)) as e)) then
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
$$;
revoke all on function public.admin_upsert_place(jsonb, timestamptz, text) from public, anon, service_role;
grant execute on function public.admin_upsert_place(jsonb, timestamptz, text) to authenticated;
comment on function public.admin_upsert_place(jsonb, timestamptz, text) is
  'Saves a place (06 §9.7 Places): admin with MFA and a reason of 10-500 characters; create or update the keys given with the updated_at it read (version_conflict); a campus_gate within 1000 m of its campus point (gate_too_far); kind and campus fixed after create; one place.create or place.update audit row, without a coordinate.';

create function public.admin_set_place_active(p_place_id uuid, p_active boolean, p_reason text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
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
  if not found then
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
$$;
revoke all on function public.admin_set_place_active(uuid, boolean, text) from public, anon, service_role;
grant execute on function public.admin_set_place_active(uuid, boolean, text) to authenticated;
comment on function public.admin_set_place_active(uuid, boolean, text) is
  'Opens or closes a place (06 §9.7 Places): admin with MFA and a reason of 10-500 characters; never deletes; one place.activate or place.deactivate audit row.';
