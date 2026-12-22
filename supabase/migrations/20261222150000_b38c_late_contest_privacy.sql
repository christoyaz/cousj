-- B38c part 4 (02 §6.8.2, 08 §23; the student's decision of Tue 22 Dec 2026): a late-arrival contest's reason and
-- note are the driver's to write and the driver's and staff's to read. Until now `disputes_select` let every
-- participant of the trip read a trip-level dispute (02 §6.8.2: "everyone whose mark or money waits sees under
-- review"), so a seated passenger could read the driver's free text through the table (found by the review of
-- 20261222090000). The columns cannot be hidden per row, so the trip-participant arm now leaves `late_arrival` out:
-- the passengers read no row of it. They still see that the driver's mark is contested and its result, through
-- `get_trip_wrap_up` (`late.mark_status`), which holds no text. Every other trip-level contest keeps the arm.
-- Staff read a contest through `admin_get_dispute` and the opener through the table (opened_by), unchanged.
--
-- The member's export (20261222120000, `private.export_disputes`) mirrors the policy ("as 02 section 6.8.2's policy
-- shows them"), so it gets the same exclusion: a passenger's export holds no late-arrival contest. The driver's
-- export still holds it, with the note, as the opener.
--
-- Forward-only: the policy and the export function are replaced by their new text, nothing else changes.

drop policy disputes_select on public.disputes;
create policy disputes_select on public.disputes for select to authenticated using (
  opened_by = (select auth.uid()) or against_user_id = (select auth.uid())
  or exists (select 1 from public.bookings b
             where b.id = disputes.booking_id
               and ((select auth.uid()) in (b.passenger_id, b.driver_id)))
  or (booking_id is null and subject <> 'late_arrival' and private.rls_trip_participant(trip_id)));

create or replace function private.export_disputes(p_uid uuid) returns setof public.disputes
language sql stable set search_path = ''
as $$
  select d.* from public.disputes as d
  where d.opened_by = p_uid or d.against_user_id = p_uid
    or exists (select 1 from public.bookings as b where b.id = d.booking_id and p_uid in (b.passenger_id, b.driver_id))
    or (d.booking_id is null and (
      -- a late-arrival contest holds the driver's own text: the opener's only (above), never a passenger's
      (d.subject <> 'late_arrival' and exists (select 1 from public.trips as t
        where t.id = d.trip_id and t.driver_id = p_uid))
      or (d.subject <> 'late_arrival' and exists (select 1 from public.bookings as b join public.trips as t on t.id = b.trip_id
        where b.trip_id = d.trip_id and b.passenger_id = p_uid
          and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
          and not private.is_blocked_between(t.driver_id, p_uid)))))
$$;
revoke all on function private.export_disputes(uuid) from public, anon, authenticated, service_role;

comment on policy disputes_select on public.disputes is
  '02 §6.8.2: the opener, the member it is against, the booking''s passenger and driver, and (a trip-level contest that is not a late arrival) the trip''s participants. A late-arrival contest carries the driver''s text: only the driver and staff read it.';
