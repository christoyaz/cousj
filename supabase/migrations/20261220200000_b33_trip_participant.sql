-- B33 part 1b, the booked passenger joins the trip's links (design 02 §5.3, §6.3.3, §6.3.4, §7.2; 03 DL-9; 08 §6.3,
-- §6.8, DM-7, DM-8, V-4, V-9, PT-RT-01..03). private.rls_trip_participant was the driver alone since B28 part 1; it is
-- now the driver or a passenger holding a seat (private.rls_trip_passenger, B38 part 1c: confirmed, boarded, completed,
-- no_show, driver_no_show, disputed; a cancelled seat is none, so a cancelled passenger stops seeing the car at once).
-- A passenger must also be an active member and have no block with the driver, either way: the same gate get_trip
-- applies to a passenger (DM-7, DM-8), the live: and conversation: topics apply to their members, and the requester's
-- helper applies to a requester. The driver stays a participant in any account state, as before.
--
-- Who it feeds: the trip: Realtime topic (private.rls_trip_topic, ids and counters only), the trips row through
-- private.rls_trip_linked, the trip's stops and the trip-level disputes. The 24 h branch of rls_trip_linked for a seat
-- cancelled under a day ago and in_ride_context's bookings branch are the next parts', not widened here.
--
-- trip_stops: a passenger reads the car's stops (V-4: after acceptance everyone in the car sees every stop), but only
-- while get_trip shows them every rider. Once any rider is hidden from the caller (private.person: a block either way,
-- a suspended, banned or deleting rider; DM-7), get_trip drops that stop and the route line, since the line and the
-- legs run through the exact pickup; the legs the table grants (leg_distance_m, leg_duration_s) of the stops around a
-- hidden pickup place it just as well (Opus critique, round 1), so the passenger then reads no stop row at all and
-- takes the car from get_trip. A removed stop (a cancelled seat) is the driver's alone. owner_id, booking_id and the
-- route line stay ungranted. Residual, the student's (08 V-9, doc item 19 (f)): trips' route totals, as for a requester.
-- Expand only: one function re-created with its grants kept, one helper, one policy re-created.

create or replace function private.rls_trip_participant(p_trip uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.rls_trip_driver(p_trip)
    or (private.rls_trip_passenger(p_trip)
        and private.is_active_member((select auth.uid()))
        and not exists (select 1 from public.trips as t
                        where t.id = p_trip and private.is_blocked_between(t.driver_id, (select auth.uid()))))
$$;
revoke all on function private.rls_trip_participant(uuid) from public, anon, service_role;
grant execute on function private.rls_trip_participant(uuid) to authenticated;

-- Every rider of the trip's live stops is one private.person shows the caller (or is the caller): the two ends have no
-- booking. An RLS helper, since authenticated executes only private.rls_* (T-FN-2).
create function private.rls_trip_stops_shown(p_trip uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.trip_stops as s
                     join public.bookings as b on b.id = s.booking_id
                     where s.trip_id = p_trip and s.status <> 'removed'
                       and b.passenger_id is distinct from (select auth.uid())
                       and private.person((select auth.uid()), b.passenger_id) is null)
$$;
revoke all on function private.rls_trip_stops_shown(uuid) from public, anon, service_role;
grant execute on function private.rls_trip_stops_shown(uuid) to authenticated;

drop policy trip_stops_select on public.trip_stops;
create policy trip_stops_select on public.trip_stops for select to authenticated using (
  private.rls_trip_driver(trip_id)
  or (private.rls_trip_participant(trip_id) and status <> 'removed' and private.rls_trip_stops_shown(trip_id)));
