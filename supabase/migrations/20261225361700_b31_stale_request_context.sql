-- Issue #220 (B31; design 02 §5.3): a pending request or invite past expires_at links nobody, also before
-- job_trip_tick closes the row, as the reads and writes already treat it (#202). private.in_ride_context branch (1)
-- (from 20261221090000_b33_ride_context_bookings.sql) and private.rls_trip_requester (from
-- 20261128200000_b31_ride_requests.sql) are re-created word for word but for "and r.expires_at > now()"; same
-- signatures; the grants are written again as they were.
-- replaces: private.in_ride_context 20261221090000
-- replaces: private.rls_trip_requester 20261128200000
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
      where r.status = 'pending' and r.expires_at > now()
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

create or replace function private.rls_trip_requester(p_trip uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.ride_requests as r
    where r.trip_id = p_trip and r.passenger_id = (select auth.uid()) and r.status = 'pending' and r.expires_at > now()
      and r.driver_id is not null and not (r.driver_id = any ((select private.rls_block_set())::uuid[])))
    and private.is_active_member((select auth.uid()))
$$;
revoke all on function private.rls_trip_requester(uuid) from public, anon, service_role;
grant execute on function private.rls_trip_requester(uuid) to authenticated;
