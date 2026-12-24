-- replaces: private.job_materialise_series 20261224151000
-- replaces: svc.delete_account 20261224100000
-- replaces: private.deletion_effects 20261224211200
-- B37 part 3a (design 03 §3.6 SB-2, SB-3, SB-4): the standing weekly seats follow their series.
--  * trip_series.status trigger: paused pauses the series' active standing seats (SB-2); active again resumes the paused
--    ones whose passenger and driver are active members with no block between them (SB-3); ended ends the live ones with
--    the reason series_ended and tells the passenger (SB-4). A trigger, because every path moves a series' status: the
--    driver's pause, resume and end, a suspension that pauses the driver's series, the end-date job, deletion. The
--    caller holds the series row (FOR NO KEY UPDATE) before the status moves, so these writers are serialised.
--  * private.job_materialise_series: the end-date step ends each due series on its own, ascending (see below).
-- A block is NOT handled here, and public.block_user is not touched: ending the pair's seats inside block_user needs seat
-- locks beside its user locks and deadlocked with the materialiser and with a pause (review round 1). The block already hides
-- the seat from both members (the series_bookings policy and rls_series_member), and the renewal (a later part) skips the
-- seat of a blocked pair, silently, and the seat stays (hidden by its policy) until the block is lifted.
-- Not here: suspension and ban of a member (their own threads' functions), the renewal, the fill, retention, the export.
-- private.end_standing_seat is part 4a's. Also here, because the trigger makes it matter (a series' resume and the job take
-- its seats and then a user lock): account deletion takes the series of the member's own live standing seats first, with its own
-- (§1.8 level 2), in private.deletion_effects (part 1b's text) and in svc.delete_account (20261224100000's text), each with only
-- that lock changed. Whoever lands after another migration re-creating job_materialise_series, deletion_effects or
-- svc.delete_account rebuilds from the first one's text.

create function private.trip_series_standing_seats() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- The series row is held by the caller (FOR NO KEY UPDATE, §1.8 level 2), which serialises every writer of this series'
  -- seats (pause, resume, end, accept, a weekly cancel, the job, the deletion of its driver). The seats are locked in one
  -- ascending pass before any is written. No user lock is taken here: callers take theirs in their own order (the pair's
  -- locks in a block, the driver's in the materialiser), and a lock taken late here deadlocked with them (review round 1).
  perform 1 from public.series_bookings as sb
  where sb.series_id = new.id and sb.status in ('active', 'paused') order by sb.id for no key update of sb;
  if new.status = 'paused' then
    update public.series_bookings as sb set status = 'paused' where sb.series_id = new.id and sb.status = 'active';
  elsif new.status = 'active' and old.status = 'paused' then
    -- Only seats whose two members are active and not blocked come back (a suspended driver's series resumes, its seats wait).
    update public.series_bookings as sb set status = 'active'
    where sb.series_id = new.id and sb.status = 'paused' and sb.passenger_id is not null
      and private.is_active_member(sb.passenger_id) and private.is_active_member(sb.driver_id)
      and not private.is_blocked_between(sb.driver_id, sb.passenger_id);
  elsif new.status = 'ended' then
    for v_id in
      select sb.id from public.series_bookings as sb where sb.series_id = new.id and sb.status in ('active', 'paused')
      order by sb.id
    loop
      perform private.end_standing_seat(v_id, 'series_ended', coalesce(new.ended_at, now()), true);
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function private.trip_series_standing_seats() from public, anon, authenticated, service_role;
create trigger trip_series_standing_seats after update of status on public.trip_series
  for each row when (old.status is distinct from new.status) execute function private.trip_series_standing_seats();

-- 03 §1.8 level 2, review round 2: the end-date step of the hourly job updated every due series in one statement, in scan order, so
-- two due series of a driver could be locked in the opposite order to a deletion that locks a member's series ascending
-- (the new trigger locks each series' seats after it). Each due series is now locked, ascending, one at a time (a series held
-- by someone else is left for the next hour, as the run's own loop below already does with `skip locked`), and ended on its own,
-- which fires the trigger once per series. The rest of the function is main's text (20261224151000: the 20-entry error cap and the series FOR NO KEY UPDATE).
create or replace function private.job_materialise_series(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_made integer := 0;
  v_errors text[] := '{}';
  v_series public.trip_series;
  v_due uuid;
begin
  insert into private.job_runs (job, started_at) values ('materialise-series', pg_catalog.clock_timestamp())
  returning id into v_run;

  -- SE-4: ends_on has passed (03 §3.2); the standing bookings end with it (the trigger on trip_series.status, B37).
  for v_due in
    select s.id from public.trip_series as s
    where s.status in ('active', 'paused') and s.ends_on < (p_now at time zone s.tz)::date
    order by s.id for no key update skip locked
  loop
    update public.trip_series as s set status = 'ended', paused_until = null, ended_at = p_now where s.id = v_due;
  end loop;

  for v_series in
    select * from public.trip_series as s
    where s.status = 'active'
       or (s.status = 'paused' and s.paused_until is not null and s.paused_until <= (p_now at time zone s.tz)::date)
    -- Review round 1 (Opus): the drivers' advisory locks are taken in ascending driver id (03 §1.8), as
    -- accept_ride_request takes its two, so the job and an accept never wait on each other in a cycle.
    order by s.driver_id, s.id
    for no key update skip locked
  loop
    begin
      if v_series.status = 'paused' then
        update public.trip_series as s set status = 'active', paused_until = null where s.id = v_series.id; -- SE-3
      end if;
      v_made := v_made + cardinality(private.materialise_series(v_series.id, p_now));
    exception when others then
      v_errors := v_errors || (v_series.id::text || ': ' || sqlstate);
    end;
  end loop;

  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_made,
    error = nullif(array_to_string(v_errors[1:20], '; '), '')
      || case when cardinality(v_errors) > 20 then '; +' || (cardinality(v_errors) - 20) || ' more' else '' end
  where r.id = v_run;
  return v_made;
end;
$$;
revoke all on function private.job_materialise_series(timestamptz) from public, anon, authenticated, service_role;
comment on function private.job_materialise_series(timestamptz) is
  '03 §3.2, §6: the hourly job. SE-4 first: each due series is locked ascending and ended on its own (B37, so the standing seats follow); then each active series, and each paused one whose paused_until has come, runs materialise_series in its own block.';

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
  v_sb public.series_bookings;
  v_other uuid;
begin
  -- B37 (§1.8 level 2): the member's own live series and every series where the member holds a live standing seat, in one ascending
  -- pass, before any trip or user lock (the series' pause, resume and end take its seats and then a user lock).
  perform 1 from public.trip_series as s
  where (s.driver_id = p_uid and s.status in ('active', 'paused'))
    or s.id in (select sb.series_id from public.series_bookings as sb where sb.passenger_id = p_uid and sb.status in ('active', 'paused'))
  order by s.id for no key update of s;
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
  -- B37 (03 §3.18, SB-4; §1.8 level 6, before the bookings; the result keeps its three counts, which the audit catalogue's
  -- account.deletion_requested lists): the member's standing seats end with it, and so do those on the
  -- series of a deleted driver, which end below. The other side is told. A deleted passenger's seat rows go with the profile
  -- (a trigger on profiles), so a block they made leaves no pickup behind for the one they blocked.
  -- The member's own series are locked above; a seat of theirs on another driver's series is locked here without that series
  -- (trips, user locks, then the seat: a subset of the §1.8 chain, which no path takes the other way round). The member's pending
  -- requests first (§1.8 level 5): a driver's deletion takes a passenger's request in deletion_cancel_trip and then its standing
  -- seat, so taking them the other way round here would deadlock with it.
  perform 1 from public.ride_requests as r where r.passenger_id = p_uid and r.status = 'pending' order by r.id for update of r;
  for v_id in
    select sb.id from public.series_bookings as sb
    where sb.status in ('active', 'paused')
      and (sb.passenger_id = p_uid or sb.series_id in (select s.id from public.trip_series as s where s.driver_id = p_uid))
    order by sb.id for update of sb
  loop
    select * into v_sb from public.series_bookings as sb where sb.id = v_id;
    -- The reason says nothing about the account (03 §3.18): the passenger's own choice, or the series' end for the driver's.
    perform private.end_standing_seat(v_id, case when v_sb.passenger_id = p_uid then 'ended_by_passenger' else 'series_ended' end,
      p_now, false);
    v_other := case when v_sb.passenger_id = p_uid then v_sb.driver_id else v_sb.passenger_id end;
    perform private.tell_seat_ended(v_sb.id, v_other);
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

create or replace function svc.delete_account(p_user_id uuid, p_now timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_requested timestamptz;
  v_effects jsonb;
  v_id uuid;
  v_seats integer := 0;
  v_held text;
  v_audit bigint;
  v_admin uuid;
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
  -- The seventh-day floor (the PC manager's decision of 24 Dec): no caller that passes the real time completes a deletion earlier (the cron job does; the service key's holder, who may pass any time, is trusted as for every job).
  if p_now < private.deletion_earliest_at(v_requested) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'too_early')::text, hint = 'errors.invalid_state';
  end if;
  if exists (select 1 from private.running_trips(p_user_id)) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'trip_in_progress')::text, hint = 'errors.invalid_state';
  end if;
  -- What is still ahead ends first, under 03 §1.8's locks (series, trips, then the users); then the member is read again, the
  -- blockers once more (a contest opened, or a trip started, before the locks were held), and a refusal rolls the effects back.
  -- 03 §1.8: the series, then every trip of theirs that is not over (those the effects end, and the arrived ones the SET NULL of the
  -- delete will touch), in ascending order, before the member's own rows are locked; the effects take the same locks again.
  perform 1 from public.trip_series as s
  where (s.driver_id = p_user_id and s.status in ('active', 'paused'))
    or s.id in (select sb.series_id from public.series_bookings as sb where sb.passenger_id = p_user_id and sb.status in ('active', 'paused'))
  order by s.id for no key update of s;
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
  if p_now < private.deletion_earliest_at(v_requested) then -- the floor again, on the value read under the lock
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'too_early')::text, hint = 'errors.invalid_state';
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

  -- A suspension still running on the day, or a report still open about the member: the identity's keyed code stays (a missing
  -- ban_hash_key stops the deletion, as it stops a ban: the member waits and the job reports it). It ends with the suspension (its
  -- date `until`), and a report's id in `report_ids` goes when that report is closed (trigger on reports); a sanction decided on
  -- the report afterwards sets the end (admin_sanction_departed). The open reports are locked first, so one closing at this moment
  -- either is counted here or sees the code and releases it.
  -- The member's row first: a report filed about them at this moment needs a key share on it, so it waits, then finds the member gone.
  perform 1 from public.profiles as p where p.id = p_user_id for update;
  perform 1 from public.reports as r where r.target_user_id = p_user_id and r.status in ('open', 'in_review', 'escalated')
    order by r.id for update;
  -- 06 R-11: a report about a staff member is decided by an admin. The role goes with the account, so the report is escalated
  -- first (it then stays an admin's: admin_dismiss_report and admin_sanction_departed refuse a moderator on an escalated report).
  if exists (select 1 from public.user_roles as ur where ur.user_id = p_user_id) then
    update public.reports as r set status = 'in_review' where r.target_user_id = p_user_id and r.status = 'open';
    for v_id in select r.id from public.reports as r where r.target_user_id = p_user_id and r.status = 'in_review' order by r.id loop
      update public.reports as r set status = 'escalated' where r.id = v_id;
      v_audit := private.audit(null, 'report.escalate', 'report', v_id::text, jsonb_build_object('status', jsonb_build_array('in_review', 'escalated')),
        'Escalated when the staff member''s account was deleted.');
      -- As admin_escalate_report does (the call has no signed-in actor here, so no block can hide it): every admin who is no party is told.
      for v_admin in
        select distinct ur.user_id from public.user_roles as ur join public.reports as r on r.id = v_id
        where ur.role = 'admin' and ur.user_id <> p_user_id and private.has_role(ur.user_id, 'admin')
          and not private.is_report_party(ur.user_id, r.reporter_id, p_user_id, r.trip_id)
        order by ur.user_id
      loop
        perform private.emit('staff.report_escalated', v_admin, jsonb_build_object('report_id', v_id),
          'staff.report_escalated:' || v_id::text || ':' || v_audit::text || ':' || v_admin::text);
      end loop;
    end loop;
  end if;
  if (exists (select 1 from public.profile_private as pp where pp.user_id = p_user_id and pp.account_status = 'suspended'
        and pp.suspended_until > p_now)
      or exists (select 1 from public.reports as r where r.target_user_id = p_user_id and r.status in ('open', 'in_review', 'escalated')))
     and not exists (select 1 from private.identity_links as l where l.user_id = p_user_id) then
    -- No identity to keep a code of: the member would come back fresh. Fails closed: the member waits and the job reports it.
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'identity_missing')::text, hint = 'errors.invalid_state';
  end if;
  insert into private.banned_subjects (subject_hash, action_id, until, report_ids, kind)
  select private.subject_hash(l.tid, l.oid),
    coalesce((select m.id from public.moderation_actions as m where m.target_user_id = p_user_id and m.action = 'suspend'
      order by m.created_at desc limit 1), gen_random_uuid()),
    case when pp.account_status = 'suspended' and pp.suspended_until > p_now then pp.suspended_until end,
    coalesce((select array_agg(r.id order by r.id) from public.reports as r
      where r.target_user_id = p_user_id and r.status in ('open', 'in_review', 'escalated')), '{}'),
    'kept'
  from public.profile_private as pp join private.identity_links as l on l.user_id = pp.user_id
  where pp.user_id = p_user_id
    and ((pp.account_status = 'suspended' and pp.suspended_until > p_now)
      or exists (select 1 from public.reports as r where r.target_user_id = p_user_id and r.status in ('open', 'in_review', 'escalated')))
  -- A ban already on file stays a ban; it takes the open reports' ids, so lifting it later cannot free the member while one is open.
  on conflict (subject_hash) do update set report_ids = (select coalesce(array_agg(distinct x order by x), '{}')
    from unnest(private.banned_subjects.report_ids || excluded.report_ids) as x);

  perform private.audit(null, 'account.deleted', 'user', p_user_id::text, v_effects);
  -- The member's own exact locations do not stay on the rows that do (security review, 24 Dec): a block hid them from the member it
  -- named, and the block row goes with the profile while the other id on these rows becomes null, which every reader counts as "no
  -- block". The home pin of their trips (and the route line, which starts or ends at it) and the stops they owned lose their point (the labels, a place or locality, stay); their ride
  -- requests, which carry a pickup point, a label and a note, are deleted (a booking made from one only loses the link).
  update public.trips as t set home_pin = null, route_line = null
  where t.driver_id = p_user_id and t.status in ('arrived', 'completed', 'cancelled', 'lapsed');
  update public.trip_stops as s set point = null where s.owner_id = p_user_id;
  delete from public.ride_requests as r where r.passenger_id = p_user_id;
  -- Their weekly series first (the effects ended them): see part 5b.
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
  'B43, 03 §3.18: completes a requested account deletion in one transaction (ends what is ahead, purges, withdraws consents, keeps a one-way code for a suspension or a report still open, deletes the profile and the sign-in account, audits).';
