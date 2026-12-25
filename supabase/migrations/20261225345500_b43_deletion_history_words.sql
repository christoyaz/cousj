-- B43 (PT-PRIV-02 follow-up; design 03: the words a deleted member wrote always go): private.clear_member_free_text, as created in
-- 20261225344000_b43_deletion_free_text.sql (its text copied whole, newest on main), plus one step at the end: the notes and the typed place
-- names that stay in trip_changes.fields, the history of the edits to the trips the member drove. See the step's comment for how the
-- append-only guard is kept. The trigger on public.profiles is the one already there; nothing else changes.
-- replaces: private.clear_member_free_text 20261225344000

create or replace function private.clear_member_free_text() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_row record;
  v_fields jsonb;
  v_prev text;
begin
  -- A trip somebody rode (a completed seat) keeps its place name, as design 02 keeps labels for statistics; the words go always.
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
  -- The trip-change history (trip_changes.fields, one row per edit with the old and new value) keeps the notes and the place name of
  -- every edit the member made to a trip they drove: the notes become [null, null] and the place name ["—", "—"], whether or not
  -- somebody rode the trip (the trip's own place name stays on a ridden trip, as above, but nobody needs the old and new names of an
  -- edit: no reader of the history shows them once the driver is gone). The table is append-only: a row is deleted and put back, in one
  -- pass, with the retention job's own exception to the guard (private.forbid_update_delete), set for this loop only and put back as
  -- it was after it. The row keeps its id, trip, edit_seq, editor, actor, shifted stops, time and every other field. Nothing is added:
  -- the table has no insert trigger and no notification hangs on it. Only the deleted driver's trips are reached, and only from this
  -- trigger.
  v_prev := coalesce(current_setting('cousj.retention_job', true), '');
  perform pg_catalog.set_config('cousj.retention_job', 'on', true);
  for v_row in
    delete from public.trip_changes as c using public.trips as t
    where t.id = c.trip_id and t.driver_id = old.id and (c.fields ? 'notes' or c.fields ? 'home_label')
    returning c.id, c.trip_id, c.edit_seq, c.changed_by, c.actor, c.fields, c.shifted_stops, c.created_at
  loop
    v_fields := v_row.fields;
    if v_fields ? 'notes' then
      v_fields := pg_catalog.jsonb_set(v_fields, '{notes}', '[null, null]'::jsonb);
    end if;
    if v_fields ? 'home_label' then
      v_fields := pg_catalog.jsonb_set(v_fields, '{home_label}', '["—", "—"]'::jsonb);
    end if;
    insert into public.trip_changes (id, trip_id, edit_seq, changed_by, actor, fields, shifted_stops, created_at)
    overriding system value
    values (v_row.id, v_row.trip_id, v_row.edit_seq, v_row.changed_by, v_row.actor, v_fields, v_row.shifted_stops, v_row.created_at);
  end loop;
  perform pg_catalog.set_config('cousj.retention_job', v_prev, true);
  return old;
end;
$$;
revoke all on function private.clear_member_free_text() from public, anon, authenticated, service_role;
comment on function private.clear_member_free_text() is
  'B43: trigger function; before a profile is deleted, clears the words and the typed place names it wrote on the trips and seats that stay and in the history of its trips edits (a place name becomes the one character "—").';
