-- B43 (attack test PT-PRIV-02, coordinator's brief of 24 Dec 2026): a deleted member's own free words and typed place names stay on the
-- rows that stay (the trips they drove, the seats they booked). A BEFORE DELETE trigger on public.profiles, as private.delete_member_seats
-- is, so svc.delete_account's text is not touched (it is rebuilt by other pending parts) and no other way of deleting a profile can forget it.
--  - a typed place name (NOT NULL with a non-empty check, so it becomes the one neutral character '—') is cleared unless somebody
--    really rode: a trip with a completed seat keeps its place name, and a completed seat its pickup name, as design 08 keeps labels
--    for statistics (the coordinator's word of 24 Dec 2026); a trip nobody rode, or a seat that never completed, loses it;
--  - stops they own: label becomes '—' by the same rule (a stop's label is a copy of the typed place name, and a passenger who rode reads it);
--  - trips they drove: notes and cancel_reason_text become null always, home_label by the rule above;
--  - seats they booked: pickup_label by the rule above; cancel_reason_text becomes null when the passenger made that cancel (status
--    cancelled_by_passenger);
--  - invites they sent as the driver: the note becomes null (a passenger's own request note is the passenger's, and stays);
--  - seats on trips they drove: cancel_reason_text becomes null when the driver made that cancel (status cancelled_by_driver).
-- Updates follow 03 §1.8's lock order: trips (3), ride requests (5), seats (6), stops (7). The other person's words stay. A report's evidence is a copy made when it was filed and no screen of staff reads these columns live
-- (admin_get_report and admin_get_dispute do not), so nothing a report or a contest needs is lost. The export file of the member is not
-- touched here (and trip_changes.fields, an append-only history that the shared guard private.forbid_update_delete lets only the history job delete, keeps the old and new notes and place name until that job removes it 12 months after the trip, or never while a report or dispute holds the trip; no member can read it after the deletion): their export rows go with the profile and export-sweep deletes the file at its next hourly run.

create function private.clear_member_free_text() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  -- A trip somebody rode (a completed seat) keeps its place name, as design 08 keeps labels for statistics; the words go always.
  update public.trips as t set notes = null, cancel_reason_text = null,
    home_label = case when exists (select 1 from public.bookings as c where c.trip_id = t.id and c.status = 'completed')
      then t.home_label else '—' end
  where t.driver_id = old.id;
  update public.ride_requests as q set note = null where q.driver_id = old.id and q.kind = 'invite';
  update public.bookings as b set
    pickup_label = case when b.status = 'completed' then b.pickup_label else '—' end,
    cancel_reason_text = case when b.status = 'cancelled_by_passenger' then null else b.cancel_reason_text end
  where b.passenger_id = old.id;
  update public.bookings as b set cancel_reason_text = null
  where b.driver_id = old.id and b.status = 'cancelled_by_driver';
  update public.trip_stops as s set label = '—' where s.owner_id = old.id and not (
    case when s.booking_id is not null
      then exists (select 1 from public.bookings as c where c.id = s.booking_id and c.status = 'completed')
      else exists (select 1 from public.bookings as c where c.trip_id = s.trip_id and c.status = 'completed') end);
  return old;
end;
$$;
revoke all on function private.clear_member_free_text() from public, anon, authenticated, service_role;
comment on function private.clear_member_free_text() is
  'B43: trigger function; before a profile is deleted, clears the words and the typed place names it wrote on the trips and seats that stay (a place name becomes the one character "—").';
create trigger profiles_clear_member_free_text before delete on public.profiles
  for each row execute function private.clear_member_free_text();
