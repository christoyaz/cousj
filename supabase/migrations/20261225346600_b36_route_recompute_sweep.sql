-- B36 part 5b (design 03 §3.7 "Removing a stop", §4.3, §6 route-retry; 04 §3.3.4): the database side of trip-quote's
-- recompute sweep. trip-quote is woken without data (private.call_function, a signed header, B13a) and claims its own
-- work, as notify-dispatch does:
--  1. svc.recompute_candidates(p_limit): the trips to recompute, soonest first, at most 20: future scheduled or boarding
--     trips whose route is stale or estimated, or built on another OSRM dataset than route.osrm_dataset_version (unset
--     counts as none), except a trip whose route as it stands was quoted for recompute in the last 30 minutes (the apply
--     dropped that quote, and the same inputs would be dropped again: without this, trips the apply cannot fix would
--     fill the 20 places for ever). A read, no lock: two wakes may take the same trip, and svc.apply_route_recompute drops the
--     second (the route version moved: T-ST-6).
--  2. svc.recompute_context(p_trip_id): the trip's context at its own departure, for a scheduled or boarding trip: the
--     edit context (live stops with their promises and legs, the campus end, the settings, the holidays) plus the
--     trip's driver (the quote's requester) and route_status. private.trip_quote_context is the body of
--     svc.edit_quote_context (20261222130000) moved as it was with the states it accepts as an argument; the edit
--     context is re-created to call it with ('scheduled'): the same answers, proven again by 40-edit-quote.
-- Its version (ledger: 20261225346600, given 25 Dec by the landing watch) sorts after R1's (20261225345100) and main's newest then.
-- replaces: svc.edit_quote_context 20261222130000

create function private.trip_quote_context(p_trip_id uuid, p_departure_at timestamptz, p_states text[]) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_trip public.trips;
  v_ctx jsonb;
begin
  select t.* into v_trip from public.trips as t where t.id = p_trip_id;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  if v_trip.status::text <> all (p_states) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', p_states)::text,
      hint = 'errors.invalid_state';
  end if;
  -- The campus end, the settings and the holidays around the NEW departure (an empty one is quote_context's
  -- invalid_input); the driver's pin is the trip's own.
  v_ctx := svc.quote_context(v_trip.campus_id, extensions.st_y(v_trip.home_pin::extensions.geometry),
    extensions.st_x(v_trip.home_pin::extensions.geometry), p_departure_at) - 'home_label';
  return v_ctx || jsonb_build_object(
    'trip_id', v_trip.id,
    'route_version', v_trip.route_version,
    'direction', v_trip.direction,
    'departure_at', v_trip.departure_at,
    'latest_arrival_at', v_trip.latest_arrival_at,
    'route_distance_m', v_trip.route_distance_m,
    'route_duration_s', v_trip.route_duration_s,
    'stops', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id, 'seq', s.seq, 'kind', s.kind,
          'point', jsonb_build_array(extensions.st_x(s.point::extensions.geometry),
            extensions.st_y(s.point::extensions.geometry)),
          'label', s.label, 'planned_eta_at', s.planned_eta_at, 'promised_at', s.promised_at,
          'leg_distance_m', s.leg_distance_m, 'leg_duration_s', s.leg_duration_s) order by s.seq), '[]'::jsonb)
      from public.trip_stops as s where s.trip_id = v_trip.id and s.status <> 'removed'));
end;
$$;
revoke all on function private.trip_quote_context(uuid, timestamptz, text[]) from public, anon, authenticated, service_role;
comment on function private.trip_quote_context(uuid, timestamptz, text[]) is
  'B36, 03 §4.3: the trip, its live stops and legs and the context around a departure, for a trip in one of the states.';

create or replace function svc.edit_quote_context(p_trip_id uuid, p_departure_at timestamptz) returns jsonb
language sql stable security definer set search_path = ''
as $$ select private.trip_quote_context(p_trip_id, p_departure_at, array['scheduled']) $$;
revoke all on function svc.edit_quote_context(uuid, timestamptz) from public, anon, authenticated;
grant execute on function svc.edit_quote_context(uuid, timestamptz) to service_role;
comment on function svc.edit_quote_context(uuid, timestamptz) is
  'B36, 03 §4.3: trip-quote''s edit read: the trip, its live stops and legs, the context around the new departure.';

create function svc.recompute_context(p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_trip public.trips;
begin
  select t.* into v_trip from public.trips as t where t.id = p_trip_id;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  return private.trip_quote_context(p_trip_id, v_trip.departure_at, array['scheduled', 'boarding'])
    || jsonb_build_object('driver_id', v_trip.driver_id, 'route_status', v_trip.route_status);
end;
$$;
revoke all on function svc.recompute_context(uuid) from public, anon, authenticated;
grant execute on function svc.recompute_context(uuid) to service_role;
comment on function svc.recompute_context(uuid) is
  'B36, 03 §4.3: trip-quote''s recompute read: the trip''s live stops and legs, its driver and route status, at its own departure.';

-- The read takes the clock (jobs take p_now): private.job_route_retry (the retry job) asks it with its own.
create function private.recompute_candidates(p_now timestamptz, p_limit integer default 20) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(c.id order by c.departure_at, c.id), '[]'::jsonb)
  from (select t.id, t.departure_at from public.trips as t
    where t.status in ('scheduled', 'boarding') and t.departure_at > p_now
      and (t.route_status in ('stale', 'estimated')
        or (private.setting('route.osrm_dataset_version') #>> '{}' <> 'unset'
          and t.osrm_dataset_version is distinct from private.setting('route.osrm_dataset_version') #>> '{}'))
      -- A recompute quote stored for the route as it stands and not applied (an applied one moves the version) was
      -- dropped by the apply (a promise it would break, an overlap): the same inputs give the same answer, so wait.
      -- A straight-line fallback quote is no reason to wait: the apply drops it over an estimate, and OSRM's return
      -- changes the answer (04 §3.7: a real route within minutes of its return).
      and not exists (select 1 from private.route_quotes as q
        where q.trip_id = t.id and q.mode = 'recompute' and q.route_version = t.route_version
          and not q.estimated and q.provider <> 'fallback'
          and q.created_at > p_now - interval '30 minutes')
    order by t.departure_at, t.id
    limit least(greatest(coalesce(p_limit, 20), 1), 20)) as c
$$;
revoke all on function private.recompute_candidates(timestamptz, integer) from public, anon, authenticated, service_role;
comment on function private.recompute_candidates(timestamptz, integer) is
  'B36, 04 §3.3.4: the ids of up to 20 future scheduled or boarding trips whose route needs a recompute at p_now, soonest first, leaving out one whose route as it stands was quoted in the 30 minutes before p_now (a straight-line fallback quote does not count).';

create function svc.recompute_candidates(p_limit integer default 20) returns jsonb
language sql stable security definer set search_path = ''
as $$ select private.recompute_candidates(now(), p_limit) $$;
revoke all on function svc.recompute_candidates(integer) from public, anon, authenticated;
grant execute on function svc.recompute_candidates(integer) to service_role;
comment on function svc.recompute_candidates(integer) is
  'B36, 04 §3.3.4: trip-quote''s sweep work: private.recompute_candidates at now().';
