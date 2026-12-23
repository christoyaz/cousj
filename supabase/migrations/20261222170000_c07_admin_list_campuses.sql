-- C07 part 1 (design 06 §9.7 list view and §10's row for admin_list_campuses; 02 §6.2.1; 08 §13): the console's campuses
-- list. One read of every `campuses` row, closed ones included, with the fields the edit form needs and the counts the
-- list shows: trip occurrences in the next 7 days (168 hours, as the Overview), active series, open passenger pins and
-- active gates, and whether the geofence is an outline or the fallback circle. Counts only: no member, no pin, no
-- coordinate of a member (06 R-8); the reference point and the outline are the campus's own, a public place. A moderator
-- and an admin read it (06 §10: the page is read-only for a moderator); not audited, as the other lists.
-- Decided by Claude: "active series" is status `active` (a paused or ended series is not counted); "open pins" are the
-- open passenger requests that have not expired; "trips" are the trips departing in the next 168 hours that are not
-- cancelled or lapsed (the Overview's predicate). The campus-closing rule of 06 §9.7 (`campus_in_use`, the next part)
-- uses the series and pin predicates as they are, but it needs every future trip, not the next 168 hours: it must not
-- reuse `trips_next_7d`. The point and the outline come back to 5 decimals (02 §1.2), so a form must post back only
-- what the admin changed.

create function public.admin_list_campuses() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_now constant timestamptz := now();
  v_rows jsonb;
begin
  perform private.require_staff('moderator'); -- 06 §5.2: a live staff role, MFA and a recent SSO

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'code', c.code, 'name', c.name, 'short_name', c.short_name, 'aliases', to_jsonb(c.aliases),
      'address', c.address,
      'location', extensions.st_asgeojson(c.location::extensions.geometry, 5)::jsonb,
      'geofence', case when c.geofence is null then null
                       else extensions.st_asgeojson(c.geofence::extensions.geometry, 5)::jsonb end,
      'geofence_kind', case when c.geofence is null then 'fallback' else 'outline' end,
      'active', c.active, 'sort', c.sort,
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
  'The console campuses list (06 §9.7): moderator or admin with MFA; every campus row (closed ones too) with its form fields and counts of trips in the next 7 days, active series, open pins and active gates; counts only, no member or pin; not audited.';
