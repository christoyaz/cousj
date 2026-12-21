-- B32 part 3a, B2 (design 02 §12.2, 03 §4.4, 05 M28's "Invited" row; 08 V-3, §9.1). search_passenger_requests keeps a
-- pin the caller already invited from this trip in the list and flags it `invited`, so the driver's board can show
-- the row as "Invited" (S0-104: the row then reads "Invited", the next match is selected). Today a pending invite
-- links the member to the trip, so "no pending or accepted request or invite on this trip" drops the invited pin and
-- the row would vanish the moment the driver taps Invite. The one exception to that rule is the caller's own
-- pending invite, on this trip, from this very pin; the flag is exactly that and never anything else, so another
-- driver, another pin, or a withdrawn, declined, expired or accepted invite never show it. Every other filter still
-- wins (an inactive or blocked member, a pin that is no longer open or does not accept invites, a live seat).
-- The new key reveals nothing the driver does not know: it is the driver's own invite. Nothing else in the function
-- moves.

-- 03 §4.4, 04 §2.6, 08 V-3: the open pins along the caller's own trip, at most match.max_results (≤ 20). The
-- checks: an active member; the trip exists and the caller drives it (else not_found, as an unknown trip: a pin
-- search never reveals someone else's trip); scheduled (else invalid_state); the two limits of 08 §14.2. A trip past
-- its invite cut-off (departure − request.expiry_before_departure, DL-11) has no pin to offer.
create or replace function public.search_passenger_requests(p_trip_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_trip public.trips;
  v_to boolean;
  v_window_s integer;
  v_radius_m integer;
  v_bucket_s integer;
  v_limit integer;
  v_blocked uuid[];
begin
  perform private.assert_active_member(v_uid);
  select * into v_trip from public.trips as t where t.id = p_trip_id;
  if not found or v_trip.driver_id is distinct from v_uid then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  if v_trip.status <> 'scheduled' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('status', v_trip.status)::text, hint = 'errors.invalid_state';
  end if;
  perform private.rl_hit('search_passenger_requests', v_uid::text,
    (private.setting('limits.pin_search_per_10min') #>> '{}')::integer, interval '10 minutes');
  perform private.rl_hit('search_passenger_requests', v_uid::text,
    (private.setting('limits.pin_search_per_day') #>> '{}')::integer, interval '1 day');
  if v_trip.route_line is null or v_trip.departure_at
      - make_interval(mins => (private.setting('request.expiry_before_departure') #>> '{}')::integer) <= v_now then
    return '[]'::jsonb;
  end if;

  v_to := v_trip.direction = 'to_campus';
  v_window_s := 60 * (private.setting('match.time_window_min') #>> '{}')::integer;
  v_radius_m := (private.setting('match.corridor_radius_m') #>> '{}')::integer;
  v_bucket_s := (private.setting('match.detour_bucket_s') #>> '{}')::integer;
  v_limit := least(20, (private.setting('match.max_results') #>> '{}')::integer);
  v_blocked := private.block_set(v_uid);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'passenger_request_id', m.id,
        'passenger', jsonb_build_object('first_name', pr.first_name, 'last_name', pr.last_name,
          'verified', private.is_verified(m.passenger_id)),
        'area', private.point_area(m.pin),
        'time_kind', m.time_kind,
        'needed_at', m.needed_at,
        'note', m.note,
        -- The cheap estimate (04 §2.2's formula), in whole buckets of match.detour_bucket_s, the unit 04 §2.6 ranks
        -- by: to the second it would measure the pin's distance from the line to a few metres.
        'est_detour_s', m.bucket * v_bucket_s,
        'time_delta_s', m.dt_s::integer,
        'invited', m.invited)
      order by m.bucket, abs(m.dt_s), m.created_at, m.id)
    from (
      select p.id, p.passenger_id, p.pin, p.time_kind, p.needed_at, p.note, p.created_at, e.dt_s,
        ceil(e.est_s / v_bucket_s)::integer as bucket,
        exists (select 1 from public.ride_requests as i
                where i.trip_id = v_trip.id and i.passenger_request_id = p.id and i.kind = 'invite'
                  and i.driver_id = v_uid and i.status = 'pending') as invited
      from public.passenger_requests as p
      cross join lateral (select
          2 * extensions.st_distance(v_trip.route_line, p.pin) * 1.4 / 8.33 as est_s,
          extract(epoch from p.needed_at - (case when v_to then v_trip.latest_arrival_at else v_trip.departure_at end))
            as dt_s) as e
      -- The trip's campus, direction and day (DL-18, T-CAMP-5); open and before its own cut-off; the time fit; the
      -- corridor (GiST); not the caller's own pin; the passenger active, accepting invites (08 §9.1), not blocked
      -- either way (V-5); no pending or accepted request or invite on this trip, but the caller's own pending invite from
      -- this pin, which stays and is flagged `invited`; and no live seat (confirmed or
      -- boarded) on this trip, for the same need (the same direction on the same Beirut date, any campus) or on a trip
      -- whose window meets this one's: create_invite's step 8 (03 §4.5, DL-18) answers such a pin not_found, so listing
      -- it would tell the driver that the member rides that day.
      where p.status = 'open' and p.expires_at > v_now
        and p.campus_id = v_trip.campus_id and p.direction = v_trip.direction
        and p.local_date = v_trip.occurrence_date
        and abs(e.dt_s) <= v_window_s
        and extensions.st_dwithin(v_trip.route_line, p.pin, v_radius_m)
        and p.passenger_id <> v_uid
        and not (p.passenger_id = any (v_blocked))
        and private.is_active_member(p.passenger_id)
        and exists (select 1 from public.profile_private as pp
                    where pp.user_id = p.passenger_id and pp.accept_invites)
        and not exists (select 1 from public.ride_requests as r
                        where r.trip_id = v_trip.id and r.passenger_id = p.passenger_id
                          and r.status in ('pending', 'accepted')
                          and not (r.kind = 'invite' and r.status = 'pending' and r.passenger_request_id = p.id
                                   and r.driver_id = v_uid))
        and not exists (select 1 from public.bookings as b join public.trips as t on t.id = b.trip_id
                        where b.passenger_id = p.passenger_id and b.status in ('confirmed', 'boarded')
                          and (b.trip_id = v_trip.id
                            or (t.direction = v_trip.direction
                                and (t.departure_at at time zone 'Asia/Beirut')::date
                                  = (v_trip.departure_at at time zone 'Asia/Beirut')::date)
                            or tstzrange(t.departure_at, t.window_end_at)
                              && tstzrange(v_trip.departure_at, v_trip.window_end_at)))
      order by ceil(e.est_s / v_bucket_s), abs(e.dt_s), p.created_at, p.id
      limit v_limit) as m
    join public.profiles as pr on pr.id = m.passenger_id), '[]'::jsonb);
end;
$$;
revoke all on function public.search_passenger_requests(uuid) from public, anon, service_role;
grant execute on function public.search_passenger_requests(uuid) to authenticated;
comment on function public.search_passenger_requests(uuid) is
  'B32, 03 §4.4, 08 V-3: the open pins along the caller''s scheduled trip, each as an area with the name and verified, and whether the caller already invited it.';
