-- B38c part 2b-1, the driver contests a late arrival (03 §3.10 Contest, §3.12, §4.7 open_contest; 02 §6.8.2; DS-10).
-- open_contest('late_arrival'): the trip's driver, inside the mark's 24 h window, with a reason of accident_or_emergency,
-- road_closure, police_check or other and a note. The mark is trip-level (one per trip), so the contest is one
-- trip-level dispute (booking_id null; disputes_open_trip_key allows one open per trip and subject) and the bookings are
-- left as they are, 'completed': nothing was frozen on them before X6's holds. p_booking_id is any seat of the trip
-- the driver names. The mark becomes 'disputed' (so the 24 h job leaves it) and staff are told staff.contest_new.
-- withdraw_contest already works for a trip-level contest: it only touches a booking when there is one. Deciding it
-- (admin_resolve_dispute, admin_get_dispute's pending_marks) is part 2b-2. Recorded, no money: the refunds are X6's.
--
-- Decisions (decisions log): no conversation is put on legal hold (the evidence is the arrival events and the stored
-- late figures, never a chat); passengers get no notice of the contest while nothing is held for them (X6 adds it with
-- the holds). get_trip_wrap_up's `late` carries the mark's status, so the app can tell "Contest" from "Under review".
-- open_contest and get_trip_wrap_up are main's bodies with these lines changed and nothing else.

alter type public.dispute_subject add value 'late_arrival';

-- Opens the trip-level contest on the trip's late mark. The caller (open_contest) has checked that the caller is the
-- trip's driver, the booking is the trip's and the reason and note are clean. Locks: the trip, then the mark (03 §1.8);
-- the dispute row is new, so nobody else holds it.
create function private.open_late_contest(p_uid uuid, p_now timestamptz, p_trip_id uuid, p_booking_id uuid,
  p_reason text, p_note text) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_trip public.trips;
  v_mark public.reliability_events;
  v_dispute uuid;
  v_user uuid;
begin
  select * into v_trip from public.trips as t where t.id = p_trip_id for update;
  select * into v_mark from public.reliability_events as r
  where r.trip_id = p_trip_id and r.kind = 'late_arrival' and r.role = 'driver' and r.user_id = p_uid for update;
  if not found or v_mark.status = 'disputed' or exists (select 1 from public.disputes as d
      where d.trip_id = p_trip_id and d.subject = 'late_arrival' and d.reliability_event_id = v_mark.id) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_trip.status, 'mark', coalesce(v_mark.status::text, 'none'))::text,
      hint = 'errors.invalid_state';
  end if;
  if v_mark.status <> 'pending' or p_now >= v_mark.contest_until then
    raise exception using errcode = 'PT409', message = 'too_late',
      detail = json_build_object('closed_at', coalesce(v_mark.resolved_at, v_mark.contest_until))::text,
      hint = 'errors.too_late';
  end if;

  insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, received_at)
  values (p_trip_id, null, 'contest_opened', 'driver_tap', p_uid, p_now);
  update public.reliability_events as r set status = 'disputed' where r.id = v_mark.id;
  insert into public.disputes (subject, trip_id, booking_id, reliability_event_id, opened_by, opened_role,
    against_user_id, reason_code, note, window_ends_at)
  values ('late_arrival', p_trip_id, null, v_mark.id, p_uid, 'driver', null, p_reason, p_note, v_mark.contest_until)
  returning id into v_dispute;
  for v_user in
    select distinct r.user_id from public.user_roles as r
    where r.role in ('moderator', 'admin') and not private.is_dispute_party(r.user_id, p_uid, null, p_trip_id)
  loop
    perform private.emit('staff.contest_new', v_user, jsonb_build_object('dispute_id', v_dispute),
      'staff.contest_new:' || v_dispute::text || ':' || v_user::text);
  end loop;
  return jsonb_build_object('dispute_id', v_dispute, 'booking_id', p_booking_id, 'status', 'disputed');
end;
$$;
revoke all on function private.open_late_contest(uuid, timestamptz, uuid, uuid, text, text)
  from public, anon, authenticated, service_role;

-- 03 §4.7 open_contest, main's body with the late_arrival subject opened (the driver's, trip-level) and the reason
-- list by subject (05 M41's list for the no-shows; §3.12's for a late arrival). payment stays X6's.
create or replace function public.open_contest(p_booking_id uuid, p_subject text, p_reason_code text, p_note text,
  p_client_request_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_prior jsonb;
  v public.bookings;
  v_driver uuid;
  v_side public.trip_role;
  v_mark public.reliability_events;
  v_dispute uuid;
begin
  perform private.assert_not_deleted(v_uid);
  if p_subject is null or p_subject not in ('passenger_no_show', 'driver_no_show', 'late_arrival', 'payment') then
    perform private.invalid_input('subject', 'allowed');
  end if;
  v_prior := private.idem_begin(v_uid, 'open_contest', p_client_request_id, jsonb_build_object('booking_id',
    p_booking_id, 'subject', p_subject, 'reason_code', p_reason_code, 'note', p_note));
  if v_prior is not null then
    return v_prior;
  end if;

  select * into v from public.bookings as b where b.id = p_booking_id;
  select t.driver_id into v_driver from public.trips as t where t.id = v.trip_id;
  if v.id is null or v_uid is null or v_uid is distinct from v.passenger_id and v_uid is distinct from v_driver then
    perform private.not_found('booking_id');
  end if;
  v_side := case when v_uid = v_driver then 'driver'::public.trip_role else 'passenger'::public.trip_role end;
  if (p_subject in ('passenger_no_show', 'payment')) <> (v_side = 'passenger') then
    raise exception using errcode = 'PT403', message = 'forbidden',
      detail = json_build_object('field', 'subject')::text, hint = 'errors.forbidden';
  end if;
  if p_subject = 'payment' then
    perform private.invalid_input('subject', 'not_available'); -- X6
  end if;
  if p_reason_code is null or p_reason_code <> all (case p_subject
      when 'late_arrival' then array['accident_or_emergency', 'road_closure', 'police_check', 'other']
      else array['i_was_there', 'other_side_absent', 'app_or_gps_error', 'other'] end) then
    perform private.invalid_input('reason_code', 'allowed');
  end if;
  if p_note is not null and not private.is_clean_text(p_note, 500) then
    perform private.invalid_input('note', 'clean_text_500');
  end if;
  if p_subject = 'late_arrival' then -- 03 §3.10: one trip-level contest on the trip's mark
    return private.idem_finish(v_uid, p_client_request_id,
      private.open_late_contest(v_uid, v_now, v.trip_id, v.id, p_reason_code, p_note));
  end if;

  perform 1 from public.trips as t where t.id = v.trip_id for update;
  select * into v from public.bookings as b where b.id = p_booking_id for update;
  if v.status <> (case p_subject when 'passenger_no_show' then 'no_show'::public.booking_status
      else 'driver_no_show'::public.booking_status end) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status)::text, hint = 'errors.invalid_state';
  end if;
  select * into v_mark from public.reliability_events as r
  where r.booking_id = v.id and r.kind = 'no_show' and r.role = v_side and r.user_id = v_uid
  for update;
  if not found or v_mark.status = 'disputed' or exists (select 1 from public.disputes as d
      where d.booking_id = v.id and d.reliability_event_id = v_mark.id) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'mark', coalesce(v_mark.status::text, 'none'))::text,
      hint = 'errors.invalid_state';
  end if;
  if v_mark.status <> 'pending' or v_now >= v_mark.contest_until then
    raise exception using errcode = 'PT409', message = 'too_late',
      detail = json_build_object('closed_at', coalesce(v_mark.resolved_at, v_mark.contest_until))::text,
      hint = 'errors.too_late';
  end if;

  insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, received_at)
  values (v.trip_id, v.id, 'contest_opened', case v_side when 'driver' then 'driver_tap' else 'passenger_tap' end,
    v_uid, v_now);
  v_dispute := private.open_dispute(v.id, p_subject::public.dispute_subject, v_uid, v_side::text::public.dispute_opener,
    case v_side when 'driver' then v.passenger_id else v_driver end, p_reason_code, p_note, v_mark.id,
    v_mark.contest_until);
  return private.idem_finish(v_uid, p_client_request_id,
    jsonb_build_object('dispute_id', v_dispute, 'booking_id', v.id, 'status', 'disputed'));
end;
$$;



create or replace function public.get_trip_wrap_up(p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.trips;
  v_found boolean;
  v_driver boolean;
  v_own public.bookings;
  v_mark public.reliability_events;
begin
  perform private.assert_active_member(v_uid);
  select * into v from public.trips as t where t.id = p_trip_id;
  v_found := found;
  v_driver := v_found and v.driver_id = v_uid;
  if v_found and not v_driver then
    -- bookings_live_key allows one confirmed or boarded seat per trip; the newest seat wins, as get_trip's does.
    select * into v_own from public.bookings as b
    where b.trip_id = p_trip_id and b.passenger_id = v_uid
      and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
    order by b.confirmed_at desc, b.id limit 1;
  end if;
  if not v_found or (not v_driver and (v_own.id is null or private.is_blocked_between(v_uid, v.driver_id))) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  if v.status not in ('in_progress', 'arrived', 'completed') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'allowed', array['in_progress', 'arrived', 'completed'])::text,
      hint = 'errors.invalid_state';
  end if;
  select * into v_mark from public.reliability_events as r
  where r.trip_id = v.id and r.kind = 'late_arrival' and r.status <> 'voided';
  return jsonb_build_object(
    'trip_id', v.id,
    'trip_status', v.status,
    'arrived_at', v.arrived_at,
    'bookings', coalesce((
      select jsonb_agg(y.j order by y.seq nulls last, y.confirmed_at, y.id)
      from (
        select b.id, b.confirmed_at, s.seq,
          jsonb_build_object('booking_id', b.id, 'status', b.status,
            'arrival', case when b.completed_at is not null then jsonb_build_object('at', b.completed_at,
              'source', b.arrival_source) end,
            'late', case when b.late_by_s is not null then jsonb_build_object(
              'minutes', pg_catalog.ceil(b.late_by_s / 60.0)::integer, 'mark', v_mark.id is not null,
              'contest_until', v_mark.contest_until, 'mark_status', v_mark.status) end,
            'no_show', (select jsonb_build_object('by', m.role, 'at', m.created_at, 'contest_until', m.contest_until,
                'status', m.status)
              from public.reliability_events as m
              where m.booking_id = b.id and m.kind = 'no_show' order by m.id desc limit 1))
          || case when v_driver then jsonb_build_object('rider', private.person(v_uid, b.passenger_id))
                  else '{}'::jsonb end as j
        from public.bookings as b
        left join public.trip_stops as s on s.id = b.pickup_stop_id
        where b.trip_id = v.id
          and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
          and ((v_driver and private.person(v_uid, b.passenger_id) is not null) or b.id = v_own.id)
      ) as y), '[]'));
end;
$$;
revoke all on function public.get_trip_wrap_up(uuid) from public, anon, service_role;
grant execute on function public.get_trip_wrap_up(uuid) to authenticated;
comment on function public.get_trip_wrap_up(uuid) is
  'B38, B38c, 05 M40: the driver reads every seat of a running or ended trip, a passenger their own seat: arrival, late (minutes, mark, mark_status, contest_until; null when the seat was not measured) and no-show.';

revoke all on function public.open_contest(uuid, text, text, text, uuid) from public, anon, service_role;
grant execute on function public.open_contest(uuid, text, text, text, uuid) to authenticated;
comment on function public.open_contest(uuid, text, text, text, uuid) is
  'B38, B38c, 03 §4.7 (BK-12, §3.12): the marked side contests its mark inside the window, once per mark; the driver contests the trip''s late-arrival mark (one trip-level contest, reasons accident_or_emergency, road_closure, police_check, other).';
