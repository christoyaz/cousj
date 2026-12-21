-- B33 part 1c, the 24 h branch of private.rls_trip_linked (design 02 §5.3 "or a booking of mine on p_trip cancelled
-- less than 24 h ago (booking_is_live): the trip row only", §6.3.3, §12.2 row "trips"; 08 §6.4, DM-7, DM-8, V-4, V-9).
-- A passenger whose seat was cancelled (by themselves, the driver or the system) less than 24 h ago still reads the
-- trip ROW: its only consumer is trips_select. Every other reader of the link stays shut for them: get_trip needs a
-- live seat or a pending request (it answers not_found), trip_stops and the trip: topic ask rls_trip_participant (no
-- cancelled seat), and the route line is in no member's column grant (V-9). The same gate as the passenger branch of
-- rls_trip_participant applies (as get_trip answers a passenger): an active caller and no block between them and the
-- driver, either way, so a driver's block (which cancels the seat) takes the row away at once.
-- Strictly under 24 h: cancelled_at > now() - 24 h, as 02's booking_is_live; a cancelled status always has a
-- cancelled_at (bookings_cancelled_chk). Only the body of the function changes; same signature, same ACL.
create or replace function private.rls_trip_linked(p_trip uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.rls_trip_participant(p_trip) or private.rls_trip_requester(p_trip)
    or (private.is_active_member((select auth.uid()))
      and exists (select 1 from public.bookings as b join public.trips as t on t.id = b.trip_id
                  where b.trip_id = p_trip and b.passenger_id = (select auth.uid())
                    and b.status in ('cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_system')
                    and b.cancelled_at > now() - interval '24 hours'
                    and not private.is_blocked_between(t.driver_id, (select auth.uid()))))
$$;
revoke all on function private.rls_trip_linked(uuid) from public, anon, service_role;
grant execute on function private.rls_trip_linked(uuid) to authenticated;
