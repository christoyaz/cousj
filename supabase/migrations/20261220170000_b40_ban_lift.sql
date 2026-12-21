-- B40 part 5 (FC2c), the lift of a ban (design 06 §9.3 "Lift", 02 §6.1.11 and §6.7, 03 §3.17, 08 §5.9). admin_lift_sanction
-- already refused a ban with invalid_state; now an admin with a fresh sign-in lifts it: a `lift` row, the keyed hash in
-- private.banned_subjects deleted in the same transaction, the account recomputed from the suspensions that still stand
-- (active, or suspended until the latest of them), the member told once the account is active. What the ban ended does not
-- come back: trips, seats, repeating trips and staff roles stay as they are. A ban whose account is already gone (account
-- deletion) is lifted too, so the person can sign in again: only the lift row and the deleted hash are written. A suspension
-- is lifted exactly as before. admin_lift_sanction is replaced whole (create or replace).

create or replace function public.admin_lift_sanction(p_moderation_action_id uuid, p_reason text, p_client_request_id uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_reason constant text := private.require_reason(p_reason);
  v_now constant timestamptz := now();
  v_response jsonb;
  v_target public.moderation_actions;
  v_lift uuid;
  v_status public.account_status;
  v_until timestamptz;
  v_found boolean := false;
begin
  -- 06 §5.7 DL-10: lifting a ban is an admin's, with a fresh sign-in (08 §5.9's step-up, 10 minutes), as the ban is.
  if exists (select 1 from public.moderation_actions as m where m.id = p_moderation_action_id and m.action = 'ban') then
    if not private.has_role(v_actor, 'admin') then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
    perform private.assert_recent_sso(interval '10 minutes');
  end if;
  v_response := private.idem_begin(v_actor, 'admin_lift_sanction', p_client_request_id,
    jsonb_build_object('action_id', p_moderation_action_id, 'reason', v_reason));
  if v_response is not null then
    return v_response;
  end if;
  select m.* into v_target from public.moderation_actions as m where m.id = p_moderation_action_id;
  if not found then
    perform private.not_found('moderation_action_id');
  end if;
  if v_target.action not in ('suspend', 'ban') or v_target.target_user_id is null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_target.action, 'allowed', array['suspend', 'ban'])::text, hint = 'errors.invalid_state';
  end if;
  if v_target.action = 'suspend' then
    perform private.sanction_target(v_actor, v_target.target_user_id, true);
    if v_target.ends_at <= v_now or exists (select 1 from public.moderation_actions as l where l.lifts_action_id = v_target.id) then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', 'not_in_force')::text, hint = 'errors.invalid_state';
    end if;
  else
    -- A banned account: sanction_target takes only active or suspended ones, so its checks are made here, with the profile row
    -- locked first. A deleted account has no row; its ban is still lifted (the hash is what keeps the person out).
    if v_target.target_user_id = v_actor then
      raise exception using errcode = 'PT403', message = 'self_action_forbidden', hint = 'errors.self_action_forbidden';
    end if;
    perform 1 from public.profile_private as pp where pp.user_id = v_target.target_user_id for update;
    select pp.account_status into v_status from public.profile_private as pp where pp.user_id = v_target.target_user_id;
    v_found := found;
    if exists (select 1 from public.moderation_actions as l where l.lifts_action_id = v_target.id) then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', 'not_in_force')::text, hint = 'errors.invalid_state';
    end if;
    if v_found and v_status <> 'banned' then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v_status, 'allowed', array['banned'])::text, hint = 'errors.invalid_state';
    end if;
    if private.sanction_involved(v_actor, v_target.target_user_id, v_now) then
      raise exception using errcode = 'PT403', message = 'involved_party', hint = 'errors.involved_party';
    end if;
  end if;
  insert into public.moderation_actions (target_user_id, moderator_id, action, starts_at, lifts_action_id, reason, client_request_id)
  values (v_target.target_user_id, v_actor, 'lift', v_now, v_target.id, v_reason, p_client_request_id)
  returning id into v_lift;
  if v_target.action = 'ban' then
    delete from private.banned_subjects as b where b.action_id = v_target.id;
    if v_found then
      -- Out of banned first (recompute_account_status leaves a banned account alone), then from what still stands.
      update public.profile_private as pp set account_status = 'active', suspended_until = null, status_changed_at = v_now
      where pp.user_id = v_target.target_user_id;
      perform private.recompute_account_status(v_target.target_user_id, v_now);
    end if;
  else
    perform private.recompute_account_status(v_target.target_user_id, v_now);
  end if;
  select pp.account_status, pp.suspended_until into v_status, v_until from public.profile_private as pp
  where pp.user_id = v_target.target_user_id;
  -- 03 §3.17: the series this suspension paused (paused until the day after its end, Beirut) resume, or, while another
  -- suspension still stands, wait for that one's end. A series paused for another reason has another date and stays.
  -- (A ban ended its member's series for good: nothing to resume.)
  if v_target.action = 'suspend' then
    if v_status = 'active' then
      update public.trip_series as s set status = 'active', paused_until = null
      where s.driver_id = v_target.target_user_id and s.status = 'paused'
        and s.paused_until = ((v_target.ends_at at time zone 'Asia/Beirut')::date + 1);
    elsif v_until is not null then
      update public.trip_series as s set paused_until = ((v_until at time zone 'Asia/Beirut')::date + 1)
      where s.driver_id = v_target.target_user_id and s.status = 'paused'
        and s.paused_until = ((v_target.ends_at at time zone 'Asia/Beirut')::date + 1);
    end if;
  elsif v_status = 'active' then
    -- recompute_account_status said nothing for banned to active (it saw no change): the member's client is told here.
    perform private.broadcast('user:' || v_target.target_user_id::text, 'account.changed', jsonb_build_object('status', v_status));
  end if;
  perform private.audit(v_actor, 'moderation.lift', 'user', v_target.target_user_id::text,
    jsonb_build_object('lifts_action_id', v_target.id), v_reason);
  -- Told only once the account is active again: a lift that leaves another suspension standing says nothing new.
  if v_status = 'active' then
    perform private.sanction_notify('moderation.lifted', v_target.target_user_id, jsonb_build_object('action_id', v_lift),
      'moderation.lifted:' || v_lift::text);
  end if;
  return private.idem_finish(v_actor, p_client_request_id, jsonb_build_object('action_id', v_lift,
    'lifts_action_id', v_target.id, 'status', v_status, 'suspended_until', v_until));
end;
$$;

revoke all on function public.admin_lift_sanction(uuid, text, uuid) from public, anon, service_role;
comment on function public.admin_lift_sanction(uuid, text, uuid) is
  'Lifts a suspension or a ban early (06 §9.3): moderator with MFA for a suspension, admin with a step-up for a ban, a reason of 10 to 500 characters; a new lift row, a banned identity''s hash deleted, the account recomputed from what still stands, the member told once active; nothing a ban ended comes back.';
