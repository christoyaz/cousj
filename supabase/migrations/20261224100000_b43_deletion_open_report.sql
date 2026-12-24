-- B43 part 5c (the student's rule, 24 Dec 2026, decided by the PC manager on the student's delegation): a report still open about the
-- member on the day their deletion completes keeps only a one-way code of the identity (no name, no e-mail: the ban's keyed hash in
-- private.banned_subjects) until the report is closed, or until the suspension it leads to ends, so the member cannot come back as a
-- fresh account before the matter is over. A ban it leads to keeps the code as long as the ban stands: the design gives a ban's code no
-- end (02 §6.1.11), so this adds none. Builds on part 5b (private.banned_subjects.until, the day-10 hold).
--  - private.banned_subjects.report_ids: the open reports the code waits for;
--  - svc.delete_account keeps the code for them too (replaced whole);
--  - a trigger on public.reports releases a report's id when it is closed (and deletes a code that waits for nothing else);
--  - public.admin_sanction_departed decides a report about a member whose account is gone (warn, suspend or ban), the only way a
--    sanction can follow a deletion: admin_apply_sanction needs the member's profile.

alter table private.banned_subjects add column report_ids uuid[] not null default '{}';
comment on column private.banned_subjects.report_ids is 'the open reports about the identity at an account deletion (released when each is closed, B43)';
-- ban: a ban's code (kept while the ban stands, B40); kept: a code kept after an account deletion for a suspension or for open
-- reports, which goes when it waits for nothing any more. The rows part 5b wrote (a suspension's end) are kept codes.
alter table private.banned_subjects add column kind text not null default 'ban' constraint banned_subjects_kind_chk check (kind in ('ban', 'kept'));
comment on column private.banned_subjects.kind is 'ban: kept while the ban stands; kept: a code kept after an account deletion, removed when its suspension has ended and its reports are closed (B43)';
update private.banned_subjects set kind = 'kept' where until is not null;

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue()
      || '{"moderation.departed": {"fields": ["action", "ends_at"], "reason": true}}'::jsonb)::text));
end;
$migration$;

-- The earliest moment a requested deletion may complete: the request plus seven days (168 hours), one named value (decided by the PC
-- manager on the student's delegation, 24 Dec 2026). The latest stays private.deletion_due_at (ten days). Until then the member is
-- signed out and nothing new can start, as since the request; the delay is deliberate. The one value to change if the wait changes.
create function private.deletion_earliest_at(p_requested timestamptz) returns timestamptz
language sql immutable set search_path = ''
as $$ select p_requested + pg_catalog.make_interval(hours => 168) $$;
revoke all on function private.deletion_earliest_at(timestamptz) from public, anon, authenticated, service_role;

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

-- A closed report releases its place in a code; a kept code that waits for nothing else goes (a ban's code never does).
create function private.release_report_code() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_hash bytea;
begin
  for v_hash in select b.subject_hash from private.banned_subjects as b where new.id = any (b.report_ids)
    order by b.subject_hash for update loop
    update private.banned_subjects as b set report_ids = array_remove(b.report_ids, new.id) where b.subject_hash = v_hash;
    delete from private.banned_subjects as b where b.subject_hash = v_hash and b.kind = 'kept' and b.report_ids = '{}' and b.until is null;
  end loop;
  return null;
end;
$$;
revoke all on function private.release_report_code() from public, anon, authenticated, service_role;
comment on function private.release_report_code() is
  'B43 part 5c: trigger function; a report that closes is removed from the kept codes that wait for it.';
create trigger reports_release_code after update of status on public.reports
  for each row when (new.status in ('actioned', 'dismissed') and old.status not in ('actioned', 'dismissed'))
  execute function private.release_report_code();

-- Lifting a ban (admin_lift_sanction deletes its row) while a report about the same identity is still open: the code stays, kept for
-- that report (else the member could return as a fresh account before the matter is over).
create function private.keep_code_for_open_reports() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update private.banned_subjects as b set kind = 'kept', until = null where b.subject_hash = old.subject_hash;
  return null;
end;
$$;
revoke all on function private.keep_code_for_open_reports() from public, anon, authenticated, service_role;
comment on function private.keep_code_for_open_reports() is
  'B43 part 5c: trigger function; a ban code with reports still open is turned into a kept code instead of being deleted.';
create trigger banned_subjects_keep_for_reports before delete on private.banned_subjects
  for each row when (old.kind = 'ban' and old.report_ids <> '{}') execute function private.keep_code_for_open_reports();

-- The decision on a report about a member whose account is gone (06 §9.3): the code kept for it takes the sanction's end.
create function public.admin_sanction_departed(p_report_id uuid, p_action text, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_reason constant text := private.require_reason(p_reason);
  v_now constant timestamptz := now();
  v_days constant integer := private.sanction_days(p_action);
  v_ban constant boolean := v_days < 0;
  v_until constant timestamptz := case when v_days > 0 then v_now + make_interval(hours => v_days * 24) end;
  v_report public.reports;
  v_hash bytea;
  v_audit bigint;
begin
  if v_ban then
    -- As admin_apply_sanction: a ban is an admin's, with a fresh sign-in.
    if not private.has_role(v_actor, 'admin') then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
    perform private.assert_recent_sso(interval '10 minutes');
  end if;
  select r.* into v_report from public.reports as r where r.id = p_report_id for update;
  if not found then
    perform private.not_found('report_id');
  end if;
  if v_report.target_user_id is not null then
    perform private.invalid_input('report_id', 'target'); -- the member is still here: admin_apply_sanction decides it
  end if;
  perform private.refuse_report_party(v_actor, v_report.reporter_id, null, v_report.trip_id);
  if v_report.status not in ('in_review', 'escalated') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_report.status, 'allowed', array['in_review', 'escalated'])::text,
      hint = 'errors.invalid_state';
  end if;
  if v_report.status = 'escalated' and not private.has_role(v_actor, 'admin') then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;
  if not exists (select 1 from private.banned_subjects as b where p_report_id = any (b.report_ids)) then
    perform private.not_found('report_id'); -- no code waits for it: nothing to decide on
  end if;
  for v_hash in select b.subject_hash from private.banned_subjects as b where p_report_id = any (b.report_ids)
    order by b.subject_hash for update loop
    if v_ban then
      -- The code becomes a ban's (no end: the design gives none); the other open reports' ids stay and leave as each closes, and none of
      -- them can end the ban: only a ban's own lift does.
      -- It also takes a fresh action id: a code that already had a ban's id (an older ban, on the same identity) must not leave
      -- when that older ban is lifted, because this ban was never lifted (a lift deletes the code by action id).
      update private.banned_subjects as b set kind = 'ban', until = null, action_id = gen_random_uuid() where b.subject_hash = v_hash;
    elsif v_days > 0 then
      if exists (select 1 from private.banned_subjects as b where b.subject_hash = v_hash and b.kind = 'ban') then
        -- A ban already stands on this identity: a suspension would add nothing and would be lost with that ban's lift.
        raise exception using errcode = 'PT409', message = 'invalid_state',
          detail = json_build_object('state', 'banned', 'allowed', array['warn', 'ban'])::text, hint = 'errors.invalid_state';
      end if;
      -- The code stays until the suspension ends (or a later end it already had); closing the report releases the report's id only.
      update private.banned_subjects as b set until = greatest(coalesce(b.until, v_until), v_until) where b.subject_hash = v_hash and b.kind = 'kept';
    end if;
  end loop;
  v_audit := private.audit(v_actor, 'moderation.departed', 'report', p_report_id::text,
    jsonb_strip_nulls(jsonb_build_object('action', p_action, 'ends_at', v_until)), v_reason);
  update public.reports as r set status = 'actioned', closed_by = v_actor, closed_at = v_now, resolution_reason = v_reason
  where r.id = p_report_id;
  if v_report.reporter_id is not null then
    perform private.sanction_notify('report.closed', v_report.reporter_id, jsonb_build_object('report_id', p_report_id),
      'report.closed:' || p_report_id::text || ':' || v_audit::text);
  end if;
  return jsonb_build_object('report_id', p_report_id, 'action', p_action, 'ends_at', v_until);
end;
$$;
revoke all on function public.admin_sanction_departed(uuid, text, text) from public, anon, service_role;
grant execute on function public.admin_sanction_departed(uuid, text, text) to authenticated;
comment on function public.admin_sanction_departed(uuid, text, text) is
  'B43 part 5c (06 §9.3): decides a report about a member whose account was deleted while it was open (a warning, a suspension or a ban): moderator with MFA (a ban: admin with a step-up), a reason of 10 to 500 characters; the kept code takes the suspension''s end, a ban''s stays; the reporter is told report.closed.';

comment on column private.banned_subjects.action_id is
  'the moderation_actions row of the ban or of the suspension kept after a deletion; a random id when none exists, and for a ban decided on a departed member''s report (so lifting an older ban on the identity cannot remove it) (no FK)';
