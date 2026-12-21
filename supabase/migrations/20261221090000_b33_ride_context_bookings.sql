-- B33, the bookings branch (3) of private.in_ride_context (design 02 §5.3 "(3) the same trip: driver and passenger, or
-- two passengers, with live bookings"; 08 §6.4 lines 1 and 3; DM-5, DM-7, DM-8). The function now also answers true
-- when the viewer and the subject are the driver and a passenger of one trip, or two passengers of one trip, and every
-- booking involved is live: not cancelled, or cancelled less than 24 h ago (02's booking_is_live, written out here
-- because that helper is not built; a status other than the three cancelled ones, awaiting_funds from X6-DB included,
-- stays live). The driver is the trip's driver (trips.driver_id). It is re-created word for word from
-- 20261219130001_b35_purged_thread_reads.sql (branch (1) pending requests, branch (2) a conversation not past
-- purge_after, the self, viewer, block and subject guards) but for the added branch, the same signature and the same
-- grants. A block either way, a viewer who is not an active member and a subject who is banned, deleting or suspended
-- still end every branch but the self. The consumers (profiles_select, get_person_card, the private-helper tests of
-- the matrices) follow the function; nothing else is granted here.
create or replace function private.in_ride_context(p_viewer uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when p_viewer is null or p_subject is null then false
    when p_subject = p_viewer then true
    when not private.is_active_member(p_viewer) then false
    when private.is_blocked_between(p_viewer, p_subject) then false
    when exists (select 1 from public.profile_private as t
                 where t.user_id = p_subject
                   and (t.account_status in ('banned', 'deleting')
                     or (t.account_status = 'suspended' and t.suspended_until > now()))) then false
    else exists (
      select 1 from public.ride_requests as r
      where r.status = 'pending'
        and ((r.driver_id = p_viewer and r.passenger_id = p_subject)
          or (r.passenger_id = p_viewer and r.driver_id = p_subject)))
      -- (2) a conversation between them that is not purged yet
      or exists (
        select 1 from public.conversations as c
        where c.purge_after > now()
          and ((c.driver_id = p_viewer and c.passenger_id = p_subject)
            or (c.passenger_id = p_viewer and c.driver_id = p_subject)))
      -- (3) the same trip, every booking live: the viewer's seat with the trip's driver or with the subject's seat, or
      -- the subject's seat on a trip the viewer drives
      or exists (
        select 1 from public.bookings as a join public.trips as t on t.id = a.trip_id
        where (a.status not in ('cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_system')
               or a.cancelled_at > now() - interval '24 hours')
          and ((a.passenger_id = p_viewer
                and (t.driver_id = p_subject
                  or exists (
                    select 1 from public.bookings as b
                    where b.trip_id = a.trip_id and b.passenger_id = p_subject
                      and (b.status not in ('cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_system')
                           or b.cancelled_at > now() - interval '24 hours'))))
            or (t.driver_id = p_viewer and a.passenger_id = p_subject)))
  end
$$;
revoke all on function private.in_ride_context(uuid, uuid) from public, anon, authenticated, service_role;
