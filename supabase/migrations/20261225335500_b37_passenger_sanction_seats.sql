-- replaces: private.suspend_effects 20261224111000
-- replaces: public.admin_apply_sanction 20261225328000
-- replaces: private.trip_series_standing_seats 20261225303000
-- B37 part 8h (design 03 §3.6 SB-4, §3.17, §1.8): a ban reaches the member's own standing weekly seats (as the passenger).
--  * private.suspend_effects: a ban ends them, with the reason ended_by_passenger (the driver reads the reason, and it must not
--    say why) and the driver told like for any ended seat (series_booking.ended; a ban that ended the seat with no notice would
--    be the one thing that tells the driver). The passenger is not told by this step: the sanction already tells them.
--    A suspension changes no seat of the passenger: a seat paused on a series that is still active would show the driver that the
--    passenger is suspended, so the seat stays as it is and the renewal (part 8e) makes nothing for a passenger who is not an
--    active member (SB-2 "no renewals" is met there; SB-2 as written, a paused seat, now holds for a suspended driver only, whose
--    series pause pauses the seats, and design 03 says so). For the same reason private.trip_series_standing_seats (part 3a's
--    trigger on trip_series.status) now brings back, when a series resumes, the seat of a passenger who is suspended as well as one
--    who is active (a banned or deleted passenger's seat is ended already; a block still keeps the seat paused): otherwise a
--    driver's pause and resume during a passenger's suspension would leave that seat paused on an active series, the very sign.
--  * Lock order (03 §1.8 level 2): the series where the member holds a live seat are locked FOR NO KEY UPDATE with the member's own
--    series, in one ascending pass, before any trip or user lock; the seats are then locked, ascending, as the series' own hooks do.
--  * public.admin_apply_sanction takes the same series first (the statement it already had, widened to the same predicate), before
--    the profile row and the reports it locks: a member's deletion locks the series and then the profile, and a security cancel
--    locks the series and then the reports, so a sanction that took the seats' series only inside suspend_effects, after those rows,
--    could meet them in the opposite order (found in review).
-- The three functions are the newest earlier text (suspend_effects 20261224111000, admin_apply_sanction 20261225328000, the trigger
-- function 20261225303000, all checked 24 Dec: no later migration re-creates them) with the changes marked B37. Whoever lands after another migration re-creating one of them
-- rebuilds from the first one's text.

create or replace function private.suspend_effects(p_uid uuid, p_until timestamptz, p_now timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_id uuid;
  v_seat record;
begin
  -- 03 §1.8: the member's series (2) first, as materialise_series takes it, then the trips (3) in ascending id before the
  -- member's own lock (4) and what hangs below it.
  -- NO KEY UPDATE on the series: it still shuts out materialise_series, and a driver's cancel that holds the trip can
  -- still take the foreign key's KEY SHARE on the series.
  -- B37 (03 §1.8 level 2): and every series where the member holds a live standing seat, in the same ascending pass.
  perform 1 from public.trip_series as s
  where (s.driver_id = p_uid and s.status in ('active', 'paused'))
    or s.id in (select sb.series_id from public.series_bookings as sb where sb.passenger_id = p_uid and sb.status in ('active', 'paused'))
  order by s.id for no key update of s;
  perform 1 from public.trips as t where t.id in (select private.sanction_trips(p_uid, p_until)
    union select s.trip_id from private.sanction_seats(p_uid, p_until) as s) order by t.id for update;
  -- Level 4 in one pass, in ascending id (03 §1.8): the member and everyone booked on a trip this will cancel. Taking
  -- the member's lock first and a passenger's inside moderation_cancel_trip could deadlock with a driver's cancel.
  for v_id in
    select p_uid
    union
    select b.passenger_id from public.bookings as b
    where b.trip_id in (select private.sanction_trips(p_uid, p_until)) and b.status in ('confirmed', 'boarded')
      and b.passenger_id is not null
    order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_id));
  end loop;
  for v_id in select private.sanction_trips(p_uid, p_until) order by 1 loop
    perform private.moderation_cancel_trip(v_id, p_now);
  end loop;
  for v_id in
    select s.booking_id from private.sanction_seats(p_uid, p_until) as s order by s.booking_id
  loop
    perform 1 from public.bookings as b where b.id = v_id for update;
    perform private.end_booking(v_id, 'cancelled_by_system', null::public.cancel_reason, null, false, p_now);
    perform private.sanction_notify('booking.cancelled_by_system', t.driver_id,
      jsonb_build_object('booking_id', v_id, 'trip_id', t.id, 'campus_id', t.campus_id, 'direction', t.direction,
        'departure_at', t.departure_at), 'booking.cancelled_by_system:' || v_id::text)
    from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = v_id;
  end loop;
  for v_id in
    select r.id from public.ride_requests as r where r.passenger_id = p_uid and r.status = 'pending' order by r.id for update of r
  loop
    perform private.cancel_request(v_id, 'party_inactive', p_now);
  end loop;
  update public.passenger_requests as p set status = 'cancelled' where p.passenger_id = p_uid and p.status = 'open';
  -- B37 (SB-4): a ban ends the member's own standing seats as a passenger, the driver told as for any ended seat; a suspension
  -- changes none (see the header). The series of the seats are held above. A seat already ended keeps its first ending.
  if p_until = 'infinity' then
    for v_seat in
      select sb.id, sb.driver_id from public.series_bookings as sb
      where sb.passenger_id = p_uid and sb.status in ('active', 'paused') order by sb.id for no key update of sb
    loop
      perform private.end_standing_seat(v_seat.id, 'ended_by_passenger', p_now, false);
      -- Sent as the other sanction notices are (private.sanction_notify clears the caller's claims for the call): through
      -- private.emit directly, a driver who had blocked the moderator, or the moderator as the driver, would get no notice.
      perform private.sanction_notify('series_booking.ended', v_seat.driver_id,
        jsonb_build_object('series_booking_id', sb.id, 'series_id', sb.series_id, 'campus_id', s.campus_id, 'direction', s.direction),
        'series_booking.ended:' || sb.id::text)
      from public.series_bookings as sb join public.trip_series as s on s.id = sb.series_id
      where sb.id = v_seat.id and v_seat.driver_id is not null;
    end loop;
  end if;
  -- Series: active ones pause until the day after the end (Beirut); one already paused keeps its date (the driver's own pause
  -- is never ended early by a lift, and materialise_series makes nothing for a member who is not active).
  if p_until = 'infinity' then
    -- A ban has no end (03 §3.17): the series end for good (SE-4), their future trips were cancelled above.
    update public.trip_series as s set status = 'ended', ended_at = p_now, paused_until = null
    where s.driver_id = p_uid and s.status in ('active', 'paused');
  else
    update public.trip_series as s set status = 'paused',
      paused_until = ((p_until at time zone 'Asia/Beirut')::date + 1)
    where s.driver_id = p_uid and s.status = 'active';
  end if;
  -- A trip that goes on (in progress, or arrived) loses its live sharing; a cancelled one ended with its cancel.
  for v_id in
    select s.trip_id from public.live_sessions as s join public.trips as t on t.id = s.trip_id
    where t.driver_id = p_uid and s.ended_at is null and t.status <> 'cancelled' order by s.trip_id
  loop
    perform private.end_live_sessions(v_id, 'switched_off', p_now);
  end loop;
  -- A passenger's live seat on a trip that goes on (confirmed or boarded) would keep watching: that trip's session ends
  -- with roster_changed (the same reason as a seat that leaves the roster; live_end_reason has no sanction value).
  for v_id in
    select distinct s.trip_id from public.live_sessions as s join public.bookings as b on b.trip_id = s.trip_id
    where b.passenger_id = p_uid and b.status in ('confirmed', 'boarded') and s.ended_at is null order by s.trip_id
  loop
    perform private.end_live_sessions(v_id, 'roster_changed', p_now);
  end loop;
  if p_until = 'infinity' then
    -- 02 §6.7.3: banned outranks every suspension; recompute_account_status leaves a banned account alone.
    update public.profile_private as pp set account_status = 'banned', suspended_until = null, status_changed_at = p_now
    where pp.user_id = p_uid and pp.account_status in ('active', 'suspended');
    perform private.broadcast('user:' || p_uid::text, 'account.changed', jsonb_build_object('status', 'banned'));
  else
    perform private.recompute_account_status(p_uid, p_now);
  end if;
end;
$$;
revoke all on function private.suspend_effects(uuid, timestamptz, timestamptz) from public, anon, authenticated, service_role;

-- admin_apply_sanction, re-created with one widened statement (marked B37); everything else is 20261225328000.
create or replace function public.admin_apply_sanction(p_user_id uuid, p_action text, p_reason text, p_user_message text default null,
  p_report_ids uuid[] default '{}', p_client_request_id uuid default null,
  p_reason_code text default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_reason constant text := private.require_reason(p_reason);
  v_now constant timestamptz := now();
  v_days constant integer := private.sanction_days(p_action);
  v_ban constant boolean := v_days < 0;
  v_until constant timestamptz := case when v_days > 0 then v_now + make_interval(hours => v_days * 24) end;
  v_reports constant uuid[] := (select coalesce(array_agg(distinct x order by x), '{}') from unnest(coalesce(p_report_ids, '{}')) as x
    where x is not null);
  v_suggested text;
  v_response jsonb;
  v_impact jsonb;
  v_action uuid;
  v_audit bigint;
  v_report public.reports;
  v_found integer := 0;
  v_closed integer := 0;
  v_role record;
  v_link record;
begin
  -- 06 §9.3, DL-10: a ban is an admin's, with a fresh sign-in (08 §5.9's step-up, 10 minutes), like granting a role.
  if v_ban then
    if not private.has_role(v_actor, 'admin') then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
    perform private.assert_recent_sso(interval '10 minutes');
    -- 06 §5.7: at least one admin stays active. Every ban takes the admin rows first, as admin_grant_role and
    -- admin_revoke_role do, then asks again whether the actor is still an active admin: two admins banning each other, or
    -- a ban racing a revoke, run one after the other, and the second finds itself refused.
    perform 1 from public.user_roles as ur where ur.role = 'admin' order by ur.user_id for update;
    if not private.has_role(v_actor, 'admin') then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
  elsif v_days > 0 then
    -- A suspension takes the admin rows first too, whoever the target is: a suspended admin is no longer an active admin, so two
    -- admins suspending each other would leave none, and a role granted to the target meanwhile (admin_grant_role holds these
    -- rows) is then seen by sanction_target, which reads the roles only after this lock. Then the actor's standing again: the
    -- second of two such calls finds itself suspended and refused. Who may suspend a staff member stays sanction_target's rule.
    perform 1 from public.user_roles as ur where ur.role = 'admin' order by ur.user_id for update;
    if not private.has_role(v_actor, 'moderator') then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
  end if;
  if p_user_message is not null and not private.is_clean_text(p_user_message, 300) then
    perform private.invalid_input('user_message', 'clean_text_300');
  end if;
  -- S0-82: the category the member is shown, the moderator's own pick. It is never read from a report.
  if p_reason_code is not null and v_days = 0 then
    perform private.invalid_input('reason_code', 'suspend_or_ban_only');
  end if;
  if p_reason_code is not null
    and p_reason_code not in ('unsafe_driving', 'harassment', 'false_information', 'repeated_no_shows', 'other') then
    perform private.invalid_input('reason_code', 'one_of');
  end if;
  if cardinality(v_reports) > 20 then
    perform private.invalid_input('report_ids', 'max_20');
  end if;
  v_response := private.idem_begin(v_actor, 'admin_apply_sanction', p_client_request_id, jsonb_build_object('user_id', p_user_id,
    'action', p_action, 'reason', v_reason, 'user_message', p_user_message, 'report_ids', v_reports)
    || jsonb_strip_nulls(jsonb_build_object('reason_code', p_reason_code)));
  if v_response is not null then
    return v_response;
  end if;
  -- 03 §1.8 (the Opus review of the lift, 24 Dec 2026): the member's series first, FOR NO KEY UPDATE in id order, as a deletion and a lift take
  -- them, before the profile row sanction_target locks; suspend_effects then finds them held. A warning touches no series.
  if v_days <> 0 then
    -- B37 (03 §1.8 level 2): and the series where the member holds a live standing seat, the predicate suspend_effects locks by.
    perform 1 from public.trip_series as s
    where (s.driver_id = p_user_id and s.status in ('active', 'paused'))
      or s.id in (select sb.series_id from public.series_bookings as sb where sb.passenger_id = p_user_id and sb.status in ('active', 'paused'))
    order by s.id for no key update of s;
  end if;
  perform private.sanction_target(v_actor, p_user_id, true);
  v_suggested := private.sanction_suggestion(p_user_id, v_now);
  for v_report in select r.* from public.reports as r where r.id = any (v_reports) order by r.id for update loop
    v_found := v_found + 1;
    if v_report.target_user_id is distinct from p_user_id then
      perform private.invalid_input('report_ids', 'target');
    end if;
    perform private.refuse_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id);
    if v_report.status not in ('in_review', 'escalated') then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v_report.status, 'allowed', array['in_review', 'escalated'])::text,
        hint = 'errors.invalid_state';
    end if;
    if v_report.status = 'escalated' and not private.has_role(v_actor, 'admin') then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
  end loop;
  if v_found <> cardinality(v_reports) then
    perform private.not_found('report_ids');
  end if;

  v_impact := private.sanction_impact(p_user_id, case when v_ban then 'infinity'::timestamptz else v_until end);
  insert into public.moderation_actions (target_user_id, moderator_id, action, suspend_days, starts_at, ends_at, report_ids,
    reason, user_message, client_request_id, reason_code)
  values (p_user_id, v_actor, case when v_days = 0 then 'warn' when v_ban then 'ban' else 'suspend' end::public.moderation_action_kind,
    case when v_days > 0 then v_days end, v_now, v_until, v_reports, v_reason, p_user_message, p_client_request_id,
    p_reason_code)
  returning id into v_action;

  if v_days <> 0 then
    perform private.suspend_effects(p_user_id, case when v_ban then 'infinity'::timestamptz else v_until end, v_now);
    -- 08 §5.8: the member is signed out; the next refresh fails and they sign in again to the restricted state.
    perform private.end_user_sessions(p_user_id);
  end if;
  if v_ban then
    -- 06 §9.3: staff roles go with the ban (audited as role.revoke); the keyed hash of the identity stays refused at
    -- sign-in after the account is deleted (02 §6.1.11). A missing ban_hash_key refuses the whole ban (fails closed).
    for v_role in select ur.role from public.user_roles as ur where ur.user_id = p_user_id order by ur.role for update loop
      delete from public.user_roles as ur where ur.user_id = p_user_id and ur.role = v_role.role;
      perform private.audit(v_actor, 'role.revoke', 'user', p_user_id::text, jsonb_build_object('role', v_role.role), v_reason);
    end loop;
    for v_link in select l.tid, l.oid from private.identity_links as l where l.user_id = p_user_id loop
      insert into private.banned_subjects (subject_hash, action_id) values (private.subject_hash(v_link.tid, v_link.oid), v_action)
      on conflict (subject_hash) do nothing;
    end loop;
  end if;

  v_audit := private.audit(v_actor, case when v_days = 0 then 'moderation.warn' when v_ban then 'moderation.ban' else 'moderation.suspend' end, 'user',
    p_user_id::text, case when v_days = 0 then jsonb_build_object('suggested', v_suggested, 'reports', cardinality(v_reports))
      when v_ban then jsonb_build_object('suggested', v_suggested, 'trips_cancelled', v_impact -> 'trips_cancelled',
        'bookings_cancelled', v_impact -> 'bookings_cancelled', 'reports', cardinality(v_reports))
      else jsonb_build_object('suggested', v_suggested, 'ends_at', v_until, 'trips_cancelled', v_impact -> 'trips_cancelled',
        'bookings_cancelled', v_impact -> 'bookings_cancelled', 'reports', cardinality(v_reports)) end, v_reason);
  for v_report in select r.* from public.reports as r where r.id = any (v_reports) order by r.id loop
    update public.reports as r set status = 'actioned', closed_by = v_actor, closed_at = v_now, resolution_reason = v_reason
    where r.id = v_report.id;
    v_closed := v_closed + 1;
    if v_report.reporter_id is not null then
      perform private.sanction_notify('report.closed', v_report.reporter_id, jsonb_build_object('report_id', v_report.id),
        'report.closed:' || v_report.id::text || ':' || v_audit::text);
    end if;
  end loop;
  perform private.sanction_notify(case when v_days = 0 then 'moderation.warned' when v_ban then 'moderation.banned'
      else 'moderation.suspended' end, p_user_id,
    jsonb_strip_nulls(jsonb_build_object('action_id', v_action, 'ends_at', v_until, 'user_message', p_user_message)),
    case when v_days = 0 then 'moderation.warned:' when v_ban then 'moderation.banned:' else 'moderation.suspended:' end || v_action::text);
  return private.idem_finish(v_actor, p_client_request_id, jsonb_build_object('action_id', v_action, 'action', p_action,
    'ends_at', v_until, 'status', (select pp.account_status from public.profile_private as pp where pp.user_id = p_user_id),
    'trips_cancelled', case when v_days <> 0 then v_impact -> 'trips_cancelled' else to_jsonb(0) end,
    'bookings_cancelled', case when v_days <> 0 then v_impact -> 'bookings_cancelled' else to_jsonb(0) end,
    'reports_actioned', v_closed));
end;
$$;
revoke all on function public.admin_apply_sanction(uuid, text, text, text, uuid[], uuid, text) from public, anon, service_role;
grant execute on function public.admin_apply_sanction(uuid, text, text, text, uuid[], uuid, text) to authenticated;
comment on function public.admin_apply_sanction(uuid, text, text, text, uuid[], uuid, text) is
  'Warns, suspends or bans a member (06 §9.3, 03 §3.17): moderator with MFA (a ban: admin with a step-up), a reason of 10 to 500 characters, never oneself, staff only by an admin; ends what the suspension or ban covers and signs the member out, closes the reports it names, tells the member and the reporters; one audit row. A suspension or a ban may carry the reason category the member is shown (S0-82). A ban or a suspension locks the admin rows first and checks the actor''s standing again under the lock (one admin stays active).';

-- private.trip_series_standing_seats, re-created with one changed condition (marked B37 part 8h); everything else is 20261225303000.
create or replace function private.trip_series_standing_seats() returns trigger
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
    -- Only seats whose driver is active, whose passenger is active or suspended (B37 part 8h), and who are not blocked come back (a suspended driver's series resumes, its seats wait).
    update public.series_bookings as sb set status = 'active'
    where sb.series_id = new.id and sb.status = 'paused' and sb.passenger_id is not null
      -- B37 part 8h: a suspended passenger's seat comes back too (the renewal makes nothing for them; a paused seat on an active series
      -- would show the driver the suspension). A banned or deleted passenger's seat is ended already.
      and (private.is_active_member(sb.passenger_id)
        or exists (select 1 from public.profile_private as pp where pp.user_id = sb.passenger_id and pp.account_status = 'suspended'))
      and private.is_active_member(sb.driver_id)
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
