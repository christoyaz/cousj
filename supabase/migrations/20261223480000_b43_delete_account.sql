-- B43 part 5b (design 03 §3.18 as decided 23 Dec 2026; 02 §6 "Account deletion"; 08 §20.11): the completion of an account
-- deletion that request_account_deletion scheduled. private.deletion_ready says when a member can go; svc.delete_account(uid, now)
-- takes them out in one transaction: it ends what is still ahead (private.deletion_effects, idempotent), purges what has no
-- foreign key (idempotency keys, rate-limit counters, route quotes), writes a withdraw row for each consent still granted (the
-- proof of withdrawal, kept 12 months by the retention job), deletes the profile (every
-- cascade and set null of 02 runs: profile_private, attestations, blocks, notifications and their queued pushes, push tokens,
-- exports, series, reliability events, the member's own messages; trips, seats, requests, disputes, conversations, live sessions,
-- reports and stops lose only the id) and writes one audit row, account.deleted, with counts only. A report's evidence snapshot is
-- immutable (06 §9.3, private.reports_evidence_frozen): it keeps the target's name and id as filed until the retention job deletes
-- the whole report (12 months after closure); the row's own target id is set null. The sign-in account
-- (auth.users, with its sign-in log entries in auth.audit_log_entries and a half-done sign-in in auth.flow_state) goes in the same
-- transaction; the exports bucket's files go with export-sweep.
-- Ready = a deletion was requested, no trip of theirs is running (never mid-trip, even after the tenth day: the trip jobs end it), no seat
-- of theirs under a contest (it keeps its passenger until staff decide), no mark involving them still open to contest, and, before the
-- tenth day, no open dispute either; on the tenth day an open dispute about a trip they drove is kept without the name. A suspension
-- still running on the tenth day leaves a keyed code of the identity until it ends (private.banned_subjects.until); the open-report
-- part keeps one for an open report.

-- The audit catalogue gains account.deleted; appended to whatever the function holds when this runs, so no action that landed
-- before is lost.
do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue()
      || '{"account.deleted": {"fields": ["trips_cancelled", "seats_cancelled", "requests_cancelled"], "reason": false}}'::jsonb)::text));
end;
$migration$;

-- B43 part 5b: private.deletion_effects (as 20261222650000_b43_deletion_lock_order.sql has it) with its trip set read before the
-- locks and checked again after the user locks: a seat accepted while the deletion waited for a user lock would otherwise be ended
-- under a trip lock taken after the user locks, which can deadlock with the driver's cancel of that trip (found by the ban-sessions
-- review, 24 Dec 2026). The call then stops with invalid_state (reason seat_appeared) and rolls back whole; the caller tries again.
create or replace function private.deletion_effects(p_uid uuid, p_now timestamptz) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_id uuid;
  v_trips integer := 0;
  v_seats integer := 0;
  v_requests integer := 0;
  v_n integer;
  v_locked uuid[];
begin
  perform 1 from public.trip_series as s where s.driver_id = p_uid and s.status in ('active', 'paused') order by s.id for no key update;
  v_locked := array(select x from (select private.sanction_trips(p_uid, 'infinity') as x
    union select s.trip_id from private.sanction_seats(p_uid, 'infinity') as s) as y order by x);
  perform 1 from public.trips as t where t.id = any (v_locked) order by t.id for update;
  -- 03 §1.8 level 4: every user lock the cancellations will need (the member's, and each passenger's of a trip to cancel) is
  -- taken here, in one ascending pass, before anything is cancelled: a driver's interrupt_trip locks its passengers in ascending
  -- order, so the member's own lock taken first (and a lower-id passenger's later, in deletion_cancel_trip) could deadlock with it.
  for v_id in
    select u.id from (
      select p_uid as id
      union
      select b.passenger_id from public.bookings as b
      where b.trip_id in (select x from private.sanction_trips(p_uid, 'infinity') as x
          where x not in (select r from private.running_trips(p_uid) as r))
        and b.status in ('confirmed', 'boarded') and b.passenger_id is not null) as u order by u.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_id));
  end loop;
  -- A seat or a trip that appeared while a user lock was awaited (an accept that held the member's lock committed first) is on a
  -- trip not locked above, and a trip lock taken now would come after the user locks (03 §1.8 puts trips first): it could deadlock
  -- with a driver's cancel of that trip, which holds the trip and wants the member's lock. The whole call is rolled back (a refusal, invalid_state
  -- with the reason seat_appeared) and tried again instead (the job runs hourly; a request is retried by the app): nothing is left half done.
  if exists (select 1 from (select private.sanction_trips(p_uid, 'infinity') as x
        union select s.trip_id from private.sanction_seats(p_uid, 'infinity') as s) as n where not (n.x = any (v_locked))) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'seat_appeared')::text, hint = 'errors.invalid_state';
  end if;
  for v_id in select x from private.sanction_trips(p_uid, 'infinity') as x
    where x not in (select r from private.running_trips(p_uid) as r) order by 1 loop
    perform private.deletion_cancel_trip(v_id, p_now);
    v_trips := v_trips + 1;
  end loop;
  for v_id in select s.booking_id from private.sanction_seats(p_uid, 'infinity') as s order by s.booking_id loop
    perform 1 from public.bookings as b where b.id = v_id for update;
    perform private.end_booking(v_id, 'cancelled_by_passenger', 'member_choice', null, false, p_now);
    perform private.emit('booking.cancelled_by_passenger', b.driver_id,
      jsonb_build_object('booking_id', v_id, 'trip_id', t.id, 'campus_id', t.campus_id, 'direction', t.direction,
        'late', false), 'booking.cancelled_by_passenger:' || v_id::text)
    from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = v_id and b.driver_id is not null;
    perform private.broadcast('trip:' || t.id::text, 'trip.updated', jsonb_build_object('trip_id', t.id,
      'edit_seq', t.edit_seq, 'route_version', t.route_version))
    from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = v_id;
    v_seats := v_seats + 1;
  end loop;
  for v_id in
    select r.id from public.ride_requests as r where r.passenger_id = p_uid and r.status = 'pending' order by r.id for update of r
  loop
    perform private.cancel_request(v_id, 'party_inactive', p_now);
    v_requests := v_requests + 1;
  end loop;
  update public.passenger_requests as p set status = 'cancelled' where p.passenger_id = p_uid and p.status = 'open';
  get diagnostics v_n = row_count;
  v_requests := v_requests + v_n;
  update public.trip_series as s set status = 'ended', ended_at = p_now, paused_until = null
  where s.driver_id = p_uid and s.status in ('active', 'paused');
  return jsonb_build_object('trips_cancelled', v_trips, 'seats_cancelled', v_seats, 'requests_cancelled', v_requests);
end;
$$;
revoke all on function private.deletion_effects(uuid, timestamptz) from public, anon, authenticated, service_role;
comment on function private.deletion_effects(uuid, timestamptz) is
  'B43, 03 §3.18: ends what a scheduled deletion ends at once (trips and seats not yet started, requests, pins, series), taking the series locks FOR NO KEY UPDATE, the trips, then the user locks in one ascending pass (03 §1.8); a trip or seat that appeared meanwhile stops the call with invalid_state, reason seat_appeared (retry).';

-- trips_driver_chk refuses the null driver that deleting a member sets (SET NULL) on a trip that has arrived: its contest window may
-- still be open, or a contest stays open for staff after the tenth day. The state is widened by one value (arrived); a trip not yet
-- arrived still has its driver. bookings_passenger_chk stays as it is (02 §6.4.5, tested in 31-bookings): a seat under a contest keeps
-- its passenger, so the member waits for the contest (see svc.delete_account); widening it is the student's call.
-- trips_home_pin_chk likewise: the deleted driver's pin is taken off a trip that has arrived (see svc.delete_account).
alter table public.trips drop constraint trips_home_pin_chk;
alter table public.trips add constraint trips_home_pin_chk
  check (home_pin is not null or status in ('arrived', 'completed', 'cancelled', 'lapsed'));
alter table public.trips drop constraint trips_driver_chk;
alter table public.trips add constraint trips_driver_chk
  check (driver_id is not null or status in ('arrived', 'completed', 'cancelled', 'lapsed'));

-- A suspension that outlasts the tenth day: the deletion completes anyway, and a one-way code of the identity (the ban's keyed hash,
-- private.banned_subjects) stays until the suspension ends, so the member cannot come back as a fresh, active account meanwhile
-- (the student, 24 Dec 2026). `until` is that end; a ban has none. The hourly deletion job removes a row past its `until`.
alter table private.banned_subjects add column until timestamptz;
comment on column private.banned_subjects.action_id is 'the moderation_actions row of the ban or of the suspension kept after a deletion (a random id when none is found; no FK)';
comment on column private.banned_subjects.until is 'when a suspension kept after an account deletion ends (null: a ban, kept while it stands)';

-- A mark still open to contest (pending) that involves the member as the claimant of a seat or as the driver of a trip (an arrived
-- one, or a cancelled one whose seat was marked before it was interrupted; any kind of mark, for at most the contest window):
-- the driver's contest and the passenger's counter-claim both need the other side's id, so such a member waits for the mark to be
-- confirmed or voided (the contest window, 03 §3.10), and does not wait beyond it.
create function private.deletion_marks_open(p_uid uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.reliability_events as e join public.bookings as b on b.id = e.booking_id
      where e.status = 'pending' and b.passenger_id = p_uid and b.status in ('no_show', 'driver_no_show'))
    or exists (select 1 from public.reliability_events as e join public.trips as t on t.id = e.trip_id
      where e.status = 'pending' and t.driver_id = p_uid)
$$;
revoke all on function private.deletion_marks_open(uuid) from public, anon, authenticated, service_role;
comment on function private.deletion_marks_open(uuid) is
  'B43, 03 §3.18: true while a mark still open to contest involves the member as the seat''s passenger (no-show either way) or the trip''s driver (any trip: an interrupted one keeps its marks too).';

-- What holds a requested deletion back until the tenth day, and not beyond it (the student, 24 Dec 2026): a running suspension (the
-- suspension may end first; if it outlasts the day, a code of the identity is kept, see svc.delete_account) and a report still open
-- against the member (it stays for staff, with no target id). Returns the reason, or null.
create function private.deletion_held(p_uid uuid, p_now timestamptz) returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when pp.deletion_requested_at is null or p_now >= private.deletion_due_at(pp.deletion_requested_at) then null
    when pp.account_status = 'suspended' and pp.suspended_until > p_now then 'suspended'
    when exists (select 1 from public.reports as r
        where r.target_user_id = p_uid and r.status in ('open', 'in_review', 'escalated')) then 'open_report'
  end
  from public.profile_private as pp where pp.user_id = p_uid
$$;
revoke all on function private.deletion_held(uuid, timestamptz) from public, anon, authenticated, service_role;
comment on function private.deletion_held(uuid, timestamptz) is
  'B43, 03 §3.18: why a requested deletion waits before the tenth day (a running suspension, or a report still open against the member), else null.';

-- Attack read 24 Dec: the seat a block ended showed again for the blocked member once the blocker was deleted. The text of
-- public.list_my_trips of 20261223460000_b29_my_trips_rows.sql, with one more condition on the riding side (marked below).
create or replace function public.list_my_trips(p_from timestamptz, p_to timestamptz, p_role text default 'all')
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
begin
  perform private.assert_active_member(v_uid);
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '31 days' then
    perform private.invalid_input('range', 'up_to_31_days');
  end if;
  if p_role is null or p_role not in ('all', 'driving', 'riding') then
    perform private.invalid_input('role', 'one_of');
  end if;
  return coalesce((
    select jsonb_agg(x.v order by x.departure_at, x.trip_id)
    from (
      -- The trips the caller drives.
      select t.departure_at, t.id as trip_id, jsonb_build_object(
          'side', 'driving', 'trip_id', t.id, 'booking_id', null,
          'departs_at', t.departure_at, 'latest_arrival_at', t.latest_arrival_at, 'direction', t.direction,
          'campus', jsonb_build_object('id', c.id, 'code', c.code, 'short_name', c.short_name),
          'status', t.status, 'trip_status', t.status,
          'passengers', n.passengers, 'seats_left', t.seats_total - n.passengers, 'seats_total', t.seats_total,
          'pending_requests', (
            select count(*) from public.ride_requests as r
            where r.trip_id = t.id and r.kind = 'request' and r.status = 'pending' and r.expires_at > v_now
              and not private.is_blocked_between(v_uid, r.passenger_id)),
          'weekly', private.series_weekdays(t.id) is not null, 'changed', false,
          'cancel_reason_code', t.cancel_reason_code, 'late_cancel', t.late_cancel,
          'driver', null, 'pickup_eta_at', null, 'promised_pickup_at', null) as v
      from public.trips as t
      join public.campuses as c on c.id = t.campus_id
      -- A finished drive counts who rode (capped at the car's seats, or the page schema refuses the row).
      cross join lateral (
        select case when t.status in ('arrived', 'completed')
          then least((select count(*) from public.bookings as b
            where b.trip_id = t.id and coalesce(b.status_before_dispute, b.status) = 'completed'), t.seats_total)
          else t.seats_booked end as passengers) as n
      where p_role in ('all', 'driving')
        and t.driver_id = v_uid
        and t.departure_at >= p_from and t.departure_at < p_to
        and t.departure_at >= v_now - interval '30 days'
        and (t.status <> 'cancelled' or t.departure_at < v_now or t.cancelled_at > v_now - interval '24 hours')
      union all
      -- The caller's seats: on each trip the live one, or else the latest.
      select t.departure_at, t.id, jsonb_build_object(
          'side', 'riding', 'trip_id', t.id, 'booking_id', b.id,
          'departs_at', t.departure_at, 'latest_arrival_at', t.latest_arrival_at, 'direction', t.direction,
          'campus', jsonb_build_object('id', c.id, 'code', c.code, 'short_name', c.short_name),
          'status', b.status, 'trip_status', t.status,
          'passengers', null, 'seats_left', null, 'seats_total', null, 'pending_requests', null,
          'weekly', false, 'changed', b.status = 'confirmed' and b.edit_seq_seen < t.edit_seq,
          'cancel_reason_code', case
            when b.cancel_reason_code in ('safety_block', 'moderation')
              or (b.cancel_reason_code = 'trip_cancelled' and t.cancel_reason_code in ('safety_block', 'moderation'))
              then 'other'
            when b.status = 'cancelled_by_driver' and b.cancel_reason_code = 'trip_cancelled'
              then coalesce(t.cancel_reason_code, b.cancel_reason_code)::text
            else b.cancel_reason_code::text end,
          'late_cancel', b.late_cancel,
          'driver', private.person(v_uid, t.driver_id),
          'pickup_eta_at', s.planned_eta_at, 'promised_pickup_at', s.promised_at)
      from (
        select distinct on (b.trip_id) b.*
        from public.bookings as b
        where p_role in ('all', 'riding') and b.passenger_id = v_uid
        order by b.trip_id, (b.status::text not like 'cancelled%') desc, b.created_at desc, b.id) as b
      join public.trips as t on t.id = b.trip_id
      join public.campuses as c on c.id = t.campus_id
      left join public.trip_stops as s on s.id = b.pickup_stop_id and s.status <> 'removed'
        and b.status::text not like 'cancelled%'
      where t.departure_at >= p_from and t.departure_at < p_to
        and t.departure_at >= v_now - interval '30 days'
        and (b.status::text not like 'cancelled%' or t.departure_at < v_now
          or b.cancelled_at > v_now - interval '24 hours')
        and not private.is_blocked_between(v_uid, t.driver_id)
        -- A seat a block ended (cancelled_by_system with no reason, as block_user leaves it) stays hidden once the blocker is deleted:
        -- the block row is gone and the driver is null, which counted as "no block" (attack read, 24 Dec).
        and not (t.driver_id is null and b.status = 'cancelled_by_system' and b.cancel_reason_code is null
          and t.cancel_reason_code is distinct from 'moderation')
    ) as x), '[]');
end;
$$;
revoke all on function public.list_my_trips(timestamptz, timestamptz, text) from public, anon, service_role;
grant execute on function public.list_my_trips(timestamptz, timestamptz, text) to authenticated;
comment on function public.list_my_trips(timestamptz, timestamptz, text) is
  'B36, 05 M12: the caller''s trips as driver and as passenger departing in a range of at most 31 days, soonest first.';

-- Attack read 24 Dec: a thread closed because of a block (closed_reason 'blocked') stays hidden from the blocked member when the
-- blocker is deleted. The block row cascades and the other id in the thread becomes null, which counted as "no block" and showed
-- the thread again. Text of 20261219130001_b35_purged_thread_reads.sql, with the one change: a null other member does not open a
-- thread that a block closed. (The cost: a thread kept read-only after an unblock also disappears when the other member is deleted.)
create or replace function private.conversation_member(p_viewer uuid, p_conv uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(p_viewer is not null and not exists (
    select 1 from public.profile_private as pp
    where pp.user_id = p_viewer and pp.account_status in ('banned', 'deleting')) and exists (
    select 1 from public.conversations as c
    where c.id = p_conv
      and c.purge_after > now()
      and ((c.driver_id = p_viewer and (c.passenger_id is null and c.closed_reason is distinct from 'blocked'
            or c.passenger_id is not null and not private.is_blocked_between(p_viewer, c.passenger_id)))
        or (c.passenger_id = p_viewer and (c.driver_id is null and c.closed_reason is distinct from 'blocked'
            or c.driver_id is not null and not private.is_blocked_between(p_viewer, c.driver_id))))),
    false)
$$;
revoke all on function private.conversation_member(uuid, uuid) from public, anon, authenticated, service_role;

create function private.deletion_ready(p_uid uuid, p_now timestamptz) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profile_private as pp
    where pp.user_id = p_uid
      and pp.deletion_requested_at is not null
      and not exists (select 1 from private.running_trips(p_uid))
      and not exists (select 1 from public.bookings as b where b.passenger_id = p_uid and b.status = 'disputed')
      and not private.deletion_marks_open(p_uid)
      and private.deletion_held(p_uid, p_now) is null
      and (p_now >= private.deletion_due_at(pp.deletion_requested_at)
           or jsonb_array_length(private.deletion_blockers(p_uid)) = 0))
$$;
revoke all on function private.deletion_ready(uuid, timestamptz) from public, anon, authenticated, service_role;
comment on function private.deletion_ready(uuid, timestamptz) is
  'B43, 03 §3.18: a member who asked to delete can go when no trip of theirs runs, no seat of theirs is under a contest, no mark involving them is still open to contest and, before the tenth day after the request, no open dispute is left.';

create function svc.delete_account(p_user_id uuid, p_now timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_requested timestamptz;
  v_effects jsonb;
  v_id uuid;
  v_seats integer := 0;
  v_held text;
  v_email text;
begin
  if p_user_id is null or p_now is null then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', case when p_user_id is null then 'user_id' else 'now' end, 'rule', 'required')::text,
      hint = 'errors.invalid_input';
  end if;
  select pp.deletion_requested_at into v_requested from public.profile_private as pp where pp.user_id = p_user_id;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'user_id')::text, hint = 'errors.not_found';
  end if;
  if v_requested is null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'deletion_not_requested')::text, hint = 'errors.invalid_state';
  end if;
  if exists (select 1 from private.running_trips(p_user_id)) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'trip_in_progress')::text, hint = 'errors.invalid_state';
  end if;
  -- What is still ahead ends first, under 03 §1.8's locks (series, trips, then the users); then the member is read again, the
  -- blockers once more (a contest opened, or a trip started, before the locks were held), and a refusal rolls the effects back.
  -- 03 §1.8: the series, then every trip of theirs that is not over (those the effects end, and the arrived ones the SET NULL of the
  -- delete will touch), in ascending order, before the member's own rows are locked; the effects take the same locks again.
  perform 1 from public.trip_series as s where s.driver_id = p_user_id and s.status in ('active', 'paused') order by s.id for no key update;
  perform 1 from public.trips as t where t.id in (
      select x from private.sanction_trips(p_user_id, 'infinity') as x
      union select q.trip_id from private.sanction_seats(p_user_id, 'infinity') as q
      union select a.id from public.trips as a where a.status = 'arrived' and a.driver_id = p_user_id
      union select b.trip_id from public.bookings as b join public.trips as a on a.id = b.trip_id
        where a.status = 'arrived' and b.passenger_id = p_user_id and b.status in ('confirmed', 'boarded', 'no_show', 'driver_no_show', 'disputed')
      union select c.id from public.trips as c where c.status = 'cancelled'
        and (c.driver_id = p_user_id or exists (select 1 from public.bookings as b where b.trip_id = c.id and b.passenger_id = p_user_id))
        and (exists (select 1 from public.disputes as d where d.trip_id = c.id and d.status = 'open')
          or exists (select 1 from public.reliability_events as e where e.trip_id = c.id and e.status in ('pending', 'disputed'))))
    order by t.id for update;
  v_effects := private.deletion_effects(p_user_id, p_now);
  if exists (select 1 from private.running_trips(p_user_id)) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'trip_in_progress')::text, hint = 'errors.invalid_state';
  end if;

  -- Read again under the member's lock (a second call that waited for the first finds nobody; a request taken back meanwhile
  -- is not completed), then the blockers once more: a contest may have been opened since the first look.
  select pp.deletion_requested_at into v_requested from public.profile_private as pp where pp.user_id = p_user_id for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'user_id')::text, hint = 'errors.not_found';
  end if;
  if v_requested is null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'deletion_not_requested')::text, hint = 'errors.invalid_state';
  end if;
  if p_now < private.deletion_due_at(v_requested) and jsonb_array_length(private.deletion_blockers(p_user_id)) > 0 then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'blockers')::text, hint = 'errors.invalid_state';
  end if;
  v_held := private.deletion_held(p_user_id, p_now);
  if v_held is not null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', v_held)::text, hint = 'errors.invalid_state';
  end if;
  -- A seat under a contest keeps its passenger (the seat must be 'disputed' for staff to decide it, and a disputed seat needs its
  -- passenger, 02 §6.4.5): the member waits for the decision, whatever the day.
  if exists (select 1 from public.bookings as b where b.passenger_id = p_user_id and b.status = 'disputed') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'seat_in_contest')::text, hint = 'errors.invalid_state';
  end if;
  if private.deletion_marks_open(p_user_id) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'mark_pending')::text, hint = 'errors.invalid_state';
  end if;
  -- A seat still active on a trip that has arrived (the effects end only seats on trips not yet started): the ride that was taken
  -- is completed, one that was not is cancelled. Trips first, then seats, each in ascending order (03 §1.8).
  for v_id in select b.id from public.bookings as b join public.trips as t on t.id = b.trip_id
    where b.passenger_id = p_user_id and b.status in ('confirmed', 'boarded') and t.status = 'arrived' order by b.id loop
    perform 1 from public.bookings as b where b.id = v_id for update;
    if (select b.status from public.bookings as b where b.id = v_id) = 'boarded' then
      perform private.complete_booking(v_id, 'cron', p_now);
    else
      perform private.end_booking(v_id, 'cancelled_by_passenger', 'member_choice', null, false, p_now);
      v_seats := v_seats + 1;
    end if;
  end loop;
  -- A contest keeps the mark it was opened on by a RESTRICT key, and the member's marks go with them: the contest stays for
  -- staff without it.
  update public.disputes as d set reliability_event_id = null
  where d.reliability_event_id in (select e.id from public.reliability_events as e where e.user_id = p_user_id);

  v_effects := jsonb_set(v_effects, '{seats_cancelled}', to_jsonb((v_effects ->> 'seats_cancelled')::integer + v_seats));

  -- The reminders written to passengers carry the driver's full name in their text: it goes with the driver.
  update public.notifications as n set ctx = n.ctx - 'driver_name'
  where n.ctx ? 'driver_name' and n.ctx ->> 'trip_id' in (select t.id::text from public.trips as t where t.driver_id = p_user_id);

  delete from private.idempotency_keys as k where k.user_id = p_user_id;
  -- The counters keyed by the member's id: the plain id, and the per-conversation message counter (`<conversation id>:<member id>`).
  delete from private.rate_limit_counters as c where c.subject = p_user_id::text or c.subject like '%:' || p_user_id::text;
  delete from private.route_quotes as q where q.requested_by = p_user_id;
  insert into public.consents (user_id, purpose, action, text_version, source)
  select l.user_id, l.purpose, 'withdraw', l.text_version, 'system'
  from (select distinct on (c.purpose) c.user_id, c.purpose, c.action, c.text_version
        from public.consents as c where c.user_id = p_user_id order by c.purpose, c.created_at desc, c.id desc) as l
  where l.action = 'grant';

  -- A suspension still running on the day: the identity's keyed code stays until it ends (a missing ban_hash_key stops the
  -- deletion, as it stops a ban: the member waits and the job reports it).
  if exists (select 1 from public.profile_private as pp where pp.user_id = p_user_id and pp.account_status = 'suspended'
        and pp.suspended_until > p_now)
     and not exists (select 1 from private.identity_links as l where l.user_id = p_user_id) then
    -- No identity to keep a code of: the member would come back fresh. Fails closed: the member waits and the job reports it.
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'identity_missing')::text, hint = 'errors.invalid_state';
  end if;
  insert into private.banned_subjects (subject_hash, action_id, until)
  select private.subject_hash(l.tid, l.oid),
    coalesce((select m.id from public.moderation_actions as m where m.target_user_id = p_user_id and m.action = 'suspend'
      order by m.created_at desc limit 1), gen_random_uuid()), pp.suspended_until
  from public.profile_private as pp join private.identity_links as l on l.user_id = pp.user_id
  where pp.user_id = p_user_id and pp.account_status = 'suspended' and pp.suspended_until > p_now
  on conflict (subject_hash) do nothing;

  perform private.audit(null, 'account.deleted', 'user', p_user_id::text, v_effects);
  -- The member's own exact locations do not stay on the rows that do (security review, 24 Dec): a block hid them from the member it
  -- named, and the block row goes with the profile while the other id on these rows becomes null, which every reader counts as "no
  -- block". The home pin of their trips (and the route line, which starts or ends at it) and the stops they owned lose their point (the labels, a place or locality, stay); their ride
  -- requests, which carry a pickup point, a label and a note, are deleted (a booking made from one only loses the link).
  update public.trips as t set home_pin = null, route_line = null
  where t.driver_id = p_user_id and t.status in ('arrived', 'completed', 'cancelled', 'lapsed');
  update public.trip_stops as s set point = null where s.owner_id = p_user_id;
  delete from public.ride_requests as r where r.passenger_id = p_user_id;
  -- Their weekly series first (the effects ended them): deleted with the profile, the cascade would set the series of a trip that
  -- still stands to null after the trip's own driver was set to null, and the trip's foreign key then finds no series. Deleted here, the
  -- trips' link is cleared by its own SET NULL while the trip still has its driver; the series' skipped dates cascade.
  delete from public.trip_series as ts where ts.driver_id = p_user_id;
  delete from public.profiles as p where p.id = p_user_id;
  -- The sign-in account goes in the same transaction (its sessions, refresh tokens and identities follow by the cascades of auth):
  -- no gap in which a token could still sign the member in and make a fresh, empty profile under the same id. No file of the member
  -- is owned in Storage (the exports are written by the service), so the Storage API has nothing to remove first.
  select u.email into v_email from auth.users as u where u.id = p_user_id;
  delete from auth.users as u where u.id = p_user_id;
  delete from auth.flow_state as f where f.user_id = p_user_id; -- a sign-in left half done: no foreign key, tokens of the provider
  -- The sign-in service's own log has no foreign key and holds the e-mail address and the network address: the entries made under the
  -- member's id, about it (traits), or under its e-mail address alone (a failed sign-in) go with the account, so that the ids kept
  -- elsewhere (the audit trail, the consent proof) cannot be turned back into an address (02 §6: the uuid points to nobody).
  delete from auth.audit_log_entries as e
  where e.payload ->> 'actor_id' = p_user_id::text or e.payload #>> '{traits,user_id}' = p_user_id::text
     or (v_email is not null and e.payload ->> 'actor_username' = v_email);
  return jsonb_build_object('user_id', p_user_id) || v_effects;
end;
$$;
revoke all on function svc.delete_account(uuid, timestamptz) from public, anon, authenticated;
grant execute on function svc.delete_account(uuid, timestamptz) to service_role;
comment on function svc.delete_account(uuid, timestamptz) is
  'B43, 03 §3.18: completes a requested account deletion in one transaction (ends what is ahead, purges, withdraws consents, deletes the profile and the sign-in account, audits).';
