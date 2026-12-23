-- B36 (05 M32, 03 §4.2; 02 §6.3.5): get_last_trip_change reads every change the passenger has not kept since, not
-- only the newest, so a note edit after a departure edit no longer hides the departure move. The rows read are the
-- ones the function already let a passenger read (the seat live, made after it was confirmed), from the one after
-- the booking's edit_seq_seen to the last; when the passenger has kept them all, the last row alone, as before. The
-- merge is per field: the first old value to the last new value, left out when the field ends where it began; a
-- pin's distance has no old value, so the moves add up (an upper bound, never a coordinate). The answer carries the
-- last change's change_id, edit_seq and created_at, so "Keep my seat" still sends the last edit. The driver reads
-- the last change alone, as before. A merge shows a passenger nothing a single change did not already show. The
-- body is the previous one's, apart from the rows and the fields; no table or grant changes.
create or replace function public.get_last_trip_change(p_booking_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.bookings;
  v_last integer;
  v_from integer;
begin
  perform private.assert_not_deleted(v_uid);
  select * into v from public.bookings as b where b.id = p_booking_id;
  if not found or (v.passenger_id is distinct from v_uid and v.driver_id is distinct from v_uid)
    or private.is_blocked_between(v_uid, case when v.passenger_id = v_uid then v.driver_id else v.passenger_id end) then
    perform private.not_found('booking_id');
  end if;
  -- The rows this caller may read (the passenger: a live seat and a change made after it was confirmed).
  select max(c.edit_seq) into v_last from public.trip_changes as c where c.trip_id = v.trip_id
    and (v.driver_id = v_uid or (v.status in ('confirmed', 'boarded') and c.created_at > v.confirmed_at));
  if v_last is null then
    return null;
  end if;
  -- The passenger reads from the first change after the one they kept; the driver, the last change alone.
  v_from := case when v.driver_id = v_uid then v_last else least(v_last, v.edit_seq_seen + 1) end;
  return (
    select jsonb_build_object('change_id', l.id, 'edit_seq', l.edit_seq, 'created_at', l.created_at,
      'acknowledged', v.edit_seq_seen >= l.edit_seq,
      'fields', (select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'old', m.old_value, 'new', m.new_value)
          order by m.name), '[]'::jsonb)
        from (
          select f.key as name,
            case when bool_and(jsonb_typeof(f.value) = 'array')
              then (array_agg(f.value -> 0 order by r.edit_seq))[1] else 'null'::jsonb end as old_value,
            case when bool_and(jsonb_typeof(f.value) = 'array')
              then (array_agg(f.value -> 1 order by r.edit_seq desc))[1]
              else to_jsonb(sum(case when jsonb_typeof(f.value) = 'number' then (f.value #>> '{}')::numeric end)) end
              as new_value,
            bool_and(jsonb_typeof(f.value) = 'array') as is_pair
          from public.trip_changes as r cross join lateral jsonb_each(r.fields) as f
          where r.trip_id = v.trip_id and r.edit_seq >= v_from
            and (v.driver_id = v_uid or (v.status in ('confirmed', 'boarded') and r.created_at > v.confirmed_at))
          group by f.key
        ) as m
        where not (m.is_pair and m.old_value = m.new_value)),
      'new_pickup_eta_at', (select s.planned_eta_at from public.trip_stops as s
        where s.id = v.pickup_stop_id and v.passenger_id = v_uid and s.status <> 'removed'))
    from public.trip_changes as l where l.trip_id = v.trip_id and l.edit_seq = v_last);
end;
$$;
revoke all on function public.get_last_trip_change(uuid) from public, anon, service_role;
grant execute on function public.get_last_trip_change(uuid) to authenticated;
comment on function public.get_last_trip_change(uuid) is
  'B36, 05 M32: the changes since the passenger last kept the seat, merged per field (the driver: the last change), with the passenger''s pickup time now; null when none.';
