-- B43 part 5a, the request to delete an account (design 03 §3.18 and §4.10 as decided on Wed 23 Dec 2026; 08 §20.11). A member
-- can always ask, after a fresh sign-in (the one step-up rule, 08 §5.9). What the member has ahead ends at once: trips as a driver
-- (their passengers and requesters get the usual cancellation notice, no fee and no mark), seats as a passenger, pending requests,
-- open pins and series. A trip in progress is kept so the driver may finish it, and so is a seat on one. The member is signed
-- out everywhere. The account is then "scheduled": profile_private.deletion_requested_at is set, the account status stays what
-- it was (03 §3.18's `deleting` refuses every RPC, so it is only for the moment of completion), and the member can no longer
-- start anything (private.assert_active_member and private.is_active_member refuse a scheduled account, as they refuse a
-- suspended one), while the calls that finish a trip or answer a dispute use assert_not_deleted and stay open. What is left is
-- listed by get_deletion_blockers: a trip in progress and an open dispute, either side. The completion (svc.delete_account, the
-- day-10 job, the Edge Function, the screens) comes in the next parts. No wallet balance blocks in v1 (MockWallet only).
-- Decided by Claude (technical; Christo's decision of 23 Dec 2026 fixes the rules above): the completion date is the request
-- plus ten days (Law 81, article 101), computed (no column); a second request ends what has become endable and changes
-- nothing else; the sign-out and the audit row are the first request's only; no series_bookings table exists yet (B37), its
-- standing bookings end with their own part.

create or replace function private.audit_catalogue() returns jsonb
language sql immutable set search_path = ''
as $$
  select '{
    "role.grant": {"fields": ["role"], "reason": true},
    "role.revoke": {"fields": ["role"], "reason": true},
    "role.bootstrap": {"fields": ["role"], "reason": true},
    "consent.grant": {"fields": ["purpose"], "reason": false},
    "consent.withdraw": {"fields": ["purpose"], "reason": false},
    "trip.publish": {"fields": ["campus_id", "direction"], "reason": false},
    "trip.edit": {"fields": ["edit_seq", "changed"], "reason": false},
    "booking.create": {"fields": ["trip_id"], "reason": false},
    "report.create": {"fields": ["target_kind"], "reason": false},
    "block.system_cancel": {"fields": ["trip_id", "booking_id"], "reason": false},
    "console.access_denied": {"fields": ["cause"], "reason": false},
    "console.session_start": {"fields": [], "reason": false},
    "user.search": {"fields": ["mode", "query_length", "result_ids"], "reason": false},
    "user.view": {"fields": [], "reason": false},
    "dispute.view": {"fields": ["subject"], "reason": false},
    "dispute.resolve": {"fields": ["subject", "decision", "booking_status"], "reason": true},
    "report.view": {"fields": [], "reason": false},
    "report.assign": {"fields": ["status", "assigned_to"], "reason": false},
    "report.dismiss": {"fields": ["status"], "reason": true},
    "report.escalate": {"fields": ["status"], "reason": true},
    "report.reopen": {"fields": ["status"], "reason": true},
    "moderation.warn": {"fields": ["suggested", "reports"], "reason": true},
    "moderation.suspend": {"fields": ["suggested", "ends_at", "trips_cancelled", "bookings_cancelled", "reports"],
      "reason": true},
    "moderation.ban": {"fields": ["suggested", "trips_cancelled", "bookings_cancelled", "reports"], "reason": true},
    "moderation.lift": {"fields": ["lifts_action_id"], "reason": true},
    "settings.update": {"fields": ["key", "old", "new", "version"], "reason": true},
    "export.requested": {"fields": [], "reason": false},
    "campus.create": {"fields": ["code", "name", "short_name", "aliases", "address", "active", "sort",
      "reference_point_moved_m", "outline"], "reason": true},
    "campus.update": {"fields": ["code", "name", "short_name", "aliases", "address", "active", "sort",
      "reference_point_moved_m", "outline"], "reason": true},
    "place.create": {"fields": ["name", "kind", "locality", "district", "campus"], "reason": true},
    "place.update": {"fields": ["name", "locality", "district", "moved_m"], "reason": true},
    "place.activate": {"fields": ["active"], "reason": true},
    "place.deactivate": {"fields": ["active"], "reason": true},
    "account.deletion_requested": {"fields": ["trips_cancelled", "seats_cancelled", "requests_cancelled"], "reason": false}
  }'::jsonb
$$;
revoke all on function private.audit_catalogue() from public, anon, authenticated, service_role;

-- 03 §1.2: the account may not start anything while a deletion is scheduled (a reason of its own, like a suspension's).
create or replace function private.assert_active_member(p_uid uuid) returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_reason text;
  v public.profile_private;
begin
  select * into v from public.profile_private as pp where pp.user_id = p_uid;
  v_reason := case
    when not found or v.account_status = 'deleting' then 'deleting'
    when v.account_status = 'banned' then 'banned'
    when v.deletion_requested_at is not null then 'deletion_scheduled'
    when v.account_status = 'suspended' and v.suspended_until > now() then 'suspended'
    when v.onboarded_at is null then 'onboarding_incomplete'
  end;
  if v_reason is not null then
    raise exception using
      errcode = 'PT403',
      message = 'account_inactive',
      detail = json_build_object('reason', v_reason)::text,
      hint = 'errors.account_inactive';
  end if;
end;
$$;
revoke all on function private.assert_active_member(uuid) from public, anon, authenticated, service_role;

create or replace function private.is_active_member(p_uid uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profile_private as pp
    where pp.user_id = p_uid
      and pp.onboarded_at is not null
      and pp.deletion_requested_at is null
      and (pp.account_status = 'active'
           or (pp.account_status = 'suspended' and pp.suspended_until <= now())))
$$;
revoke all on function private.is_active_member(uuid) from public, anon, authenticated, service_role;

-- The day a scheduled deletion is completed at the latest: ten days after the request (Law 81, article 101).
create function private.deletion_due_at(p_requested timestamptz) returns timestamptz
language sql immutable set search_path = ''
as $$ select p_requested + pg_catalog.make_interval(hours => 240) $$;
revoke all on function private.deletion_due_at(timestamptz) from public, anon, authenticated, service_role;

-- What is left before a deletion can complete on its own (03 §3.18): a trip in progress (as its driver, or with a seat on it)
-- and an open dispute (either side). `action` says what clears it; no label and no name, the app words each kind.
create function private.deletion_blockers(p_uid uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(x.b order by x.ord, x.id), '[]'::jsonb)
  from (
    select 1 as ord, t.id,
      jsonb_build_object('kind', 'trip_in_progress', 'id', t.id, 'action', 'finish_trip') as b
    from public.trips as t
    where t.status in ('in_progress', 'arrived')
      and (t.driver_id = p_uid or exists (
        select 1 from public.bookings as k
        where k.trip_id = t.id and k.passenger_id = p_uid and k.status in ('confirmed', 'boarded')))
    union all
    select 2, d.id, jsonb_build_object('kind', 'open_dispute', 'id', d.id, 'action', 'wait_for_staff')
    from public.disputes as d
    where d.status = 'open' and (d.opened_by = p_uid or d.against_user_id = p_uid)
  ) as x
$$;
revoke all on function private.deletion_blockers(uuid) from public, anon, authenticated, service_role;

-- 03 TR-5 and BK-8 for a deletion: one trip not yet started is cancelled as the driver's own doing (no fee, no mark, never
-- late), its live seats end, and its passengers and requesters get the usual cancellation notice. Locks in 03 §1.8's order.
create function private.deletion_cancel_trip(p_trip_id uuid, p_now timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_trip public.trips;
  v_id uuid;
  v_who uuid;
  v_ctx jsonb;
  v_told uuid[] := '{}';
begin
  select * into v_trip from public.trips as t where t.id = p_trip_id for update;
  if not found or v_trip.status not in ('scheduled', 'boarding') then
    return;
  end if;
  for v_who in
    select distinct b.passenger_id from public.bookings as b
    where b.trip_id = p_trip_id and b.status in ('confirmed', 'boarded') and b.passenger_id is not null order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_who));
  end loop;
  perform 1 from public.ride_requests as r where r.trip_id = p_trip_id and r.status = 'pending' order by r.id for update;
  perform 1 from public.bookings as b where b.trip_id = p_trip_id and b.status in ('confirmed', 'boarded') order by b.id for update;
  update public.trips as t set status = 'cancelled', cancelled_at = p_now, cancelled_by = 'member',
    cancel_reason_code = 'account_deleted', late_cancel = false where t.id = p_trip_id;
  v_ctx := jsonb_build_object('trip_id', p_trip_id, 'campus_id', v_trip.campus_id, 'direction', v_trip.direction,
    'late', false);
  for v_id, v_who in
    select b.id, b.passenger_id from public.bookings as b
    where b.trip_id = p_trip_id and b.status in ('confirmed', 'boarded') order by b.id
  loop
    perform private.end_booking(v_id, 'cancelled_by_driver', 'trip_cancelled', null, false, p_now);
    if v_who is not null and not (v_who = any (v_told)) then
      perform private.emit('trip.cancelled', v_who, v_ctx, 'trip.cancelled:' || p_trip_id::text || ':' || v_who::text);
      v_told := v_told || v_who;
    end if;
  end loop;
  for v_id, v_who in
    select r.id, r.passenger_id from public.ride_requests as r where r.trip_id = p_trip_id and r.status = 'pending' order by r.id
  loop
    perform private.cancel_request(v_id, 'trip_cancelled', p_now);
    if v_who is not null and not (v_who = any (v_told)) then
      perform private.emit('trip.cancelled', v_who, v_ctx, 'trip.cancelled:' || p_trip_id::text || ':' || v_who::text);
      v_told := v_told || v_who;
    end if;
  end loop;
  perform private.broadcast('trip:' || p_trip_id::text, 'trip.updated', jsonb_build_object('trip_id', p_trip_id,
    'edit_seq', v_trip.edit_seq, 'route_version', (select t.route_version from public.trips as t where t.id = p_trip_id)));
end;
$$;
revoke all on function private.deletion_cancel_trip(uuid, timestamptz) from public, anon, authenticated, service_role;

-- What a scheduled deletion ends at once (03 §3.18 "Handled automatically", as decided 23 Dec 2026): the member's trips not yet
-- started, their seats on trips not yet started, pending requests, open pins and series. A trip in progress and a seat on one stay
-- (live sharing is not touched). Returns the counts for the audit row. Locks as 03 §1.8 orders them (series, trips in id order,
-- then the member); safe to run again.
create function private.deletion_effects(p_uid uuid, p_now timestamptz) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_id uuid;
  v_trips integer := 0;
  v_seats integer := 0;
  v_requests integer := 0;
  v_n integer;
begin
  perform 1 from public.trip_series as s where s.driver_id = p_uid and s.status in ('active', 'paused') order by s.id for update;
  perform 1 from public.trips as t where t.id in (select private.sanction_trips(p_uid, 'infinity')
    union select s.trip_id from private.sanction_seats(p_uid, 'infinity') as s) order by t.id for update;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', p_uid));
  for v_id in select private.sanction_trips(p_uid, 'infinity') order by 1 loop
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

-- 03 §4.10: what stands between the member and a completed deletion. A read; not for an account being deleted.
create function public.get_deletion_blockers() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  perform private.assert_not_deleted(v_uid);
  return private.deletion_blockers(v_uid);
end;
$$;
revoke all on function public.get_deletion_blockers() from public, anon, service_role;
grant execute on function public.get_deletion_blockers() to authenticated;
comment on function public.get_deletion_blockers() is
  'B43, 03 §3.18: the list of what is left before a scheduled deletion completes (kind trip_in_progress or open_dispute, the id and the action that clears it); not for an account being deleted.';

-- 03 §3.18, §4.10: asks to delete the caller's account. Needs a fresh sign-in (step-up); never refused for what the member has
-- ahead, since that is ended at once. The first request signs the member out everywhere, sets deletion_requested_at and writes
-- the audit row; every request ends what has become endable and answers {requested_at, due_at, blockers}.
create function public.request_account_deletion() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_before timestamptz;
  v_requested timestamptz;
  v_effects jsonb;
begin
  perform private.assert_not_deleted(v_uid);
  perform private.assert_recent_sso(pg_catalog.make_interval(mins => (private.setting('wallet.step_up_max_age') #>> '{}')::int));
  v_effects := private.deletion_effects(v_uid, v_now);
  select pp.deletion_requested_at into v_before from public.profile_private as pp where pp.user_id = v_uid;
  v_requested := coalesce(v_before, v_now);
  if v_before is null then
    update public.profile_private as pp set deletion_requested_at = v_requested where pp.user_id = v_uid;
    delete from auth.sessions as s where s.user_id = v_uid;
    perform private.audit(v_uid, 'account.deletion_requested', 'user', v_uid::text, v_effects);
  end if;
  return jsonb_build_object('requested_at', v_requested, 'due_at', private.deletion_due_at(v_requested),
    'blockers', private.deletion_blockers(v_uid));
end;
$$;
revoke all on function public.request_account_deletion() from public, anon, service_role;
grant execute on function public.request_account_deletion() to authenticated;
comment on function public.request_account_deletion() is
  'B43, 03 §3.18: asks to delete the caller''s account after a fresh sign-in; ends what the member has ahead, keeps a trip in progress, signs the member out and schedules the deletion (due ten days later); answers {requested_at, due_at, blockers}.';

-- 02 §7.1: the account state also carries the completion date of a scheduled deletion (the app's "deletion scheduled" page).
create or replace function public.get_my_account_state() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.profile_private;
  v_suspended boolean;
begin
  perform private.assert_not_deleted(v_uid);
  select * into v from public.profile_private as pp where pp.user_id = v_uid;
  v_suspended := v.account_status = 'suspended' and v.suspended_until > now();
  return jsonb_build_object(
    'status', case
      when v.account_status = 'banned' then 'banned'
      when v_suspended then 'suspended'
      else 'active'
    end,
    'suspended_until', case when v_suspended then v.suspended_until end,
    'status_changed_at', v.status_changed_at,
    'onboarded', v.onboarded_at is not null,
    'onboarded_at', v.onboarded_at,
    'age_confirmed', exists (
      select 1 from public.attestations as a
      where a.user_id = v_uid and a.kind = 'age_18_plus' and a.withdrawn_at is null),
    'documents_awaiting', coalesce((
      select jsonb_agg(jsonb_build_object('kind', k.kind, 'version', k.version) order by k.kind)
      from (
        select d.kind, private.legal_version(d.kind) as version
        from (values ('charter'::public.legal_document_kind), ('privacy_notice')) as d (kind)
      ) as k
      where (
        select c.action = 'grant' and c.text_version = k.version
        from public.consents as c
        where c.user_id = v_uid and c.purpose::text = k.kind::text
        order by c.created_at desc, c.id desc
        limit 1
      ) is not true
    ), '[]'::jsonb),
    'driver_attested', exists (
      select 1 from public.attestations as a
      where a.user_id = v_uid and a.kind = 'driver_licence_insurance' and a.withdrawn_at is null
        and a.text_version = private.attestation_version('driver_licence_insurance')
        and (a.valid_until is null or a.valid_until > now())),
    'roles', coalesce((
      select jsonb_agg(r.role order by r.role) from public.user_roles as r where r.user_id = v_uid
    ), '[]'::jsonb),
    'locale', v.locale,
    'accept_invites', v.accept_invites,
    'deletion_requested_at', v.deletion_requested_at,
    'deletion_due_at', case when v.deletion_requested_at is not null then private.deletion_due_at(v.deletion_requested_at) end
  );
end;
$$;
revoke all on function public.get_my_account_state() from public, anon, service_role;
