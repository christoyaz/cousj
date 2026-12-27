-- B87 first part, extra X6 (design 03 §3.19, 06 §9.15, DL-15; 08 §5.9): admin_set_wallet_enabled, the only way an
-- admin turns wallet.enabled on or off (the settings save refuses the key: it is not editable). Returning the held
-- money is already the job of the trigger app_settings_wallet_off (20261225359400), so this changes the value and
-- records who did it. It turns nothing on by itself: features.wallet and features.pricing stay false.
-- The audit catalogue gains the two codes of 06 §10 (main's list plus these).
do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "wallet.kill_switch_on": {"fields": ["enabled", "holds_returned", "version"], "reason": true},
      "wallet.kill_switch_off": {"fields": ["enabled", "holds_returned", "version"], "reason": true}
    }'::jsonb)::text));
end;
$migration$;
create function public.admin_set_wallet_enabled(p_enabled boolean, p_reason text, p_confirm_text text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid;
  v_reason text;
  v_row public.app_settings;
  v_version integer;
  v_returned integer := 0;
begin
  v_actor := private.require_staff('admin');
  v_reason := private.require_reason(p_reason);
  perform private.assert_recent_sso(
    pg_catalog.make_interval(mins => (private.setting('wallet.step_up_max_age') #>> '{}')::int));
  if p_enabled is null then
    perform private.invalid_input('enabled', 'required');
  end if;
  if p_confirm_text is distinct from (case when p_enabled then 'PAID RIDES ON' else 'PAID RIDES OFF' end) then
    perform private.invalid_input('confirm_text', 'mismatch');
  end if;
  -- As the settings save: one settings lock, then the row. An accept holds the row FOR SHARE, so it finishes first
  -- or sees the new value (03 §3.19). READ COMMITTED only (03 §1.8).
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('isolation', pg_catalog.current_setting('transaction_isolation'))::text,
      hint = 'errors.invalid_state';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('settings', '00000000-0000-0000-0000-000000000000'::uuid));
  select * into v_row from public.app_settings as s where s.key = 'wallet.enabled' for update;
  v_version := v_row.version;
  if p_enabled then
    if v_row.value = 'true'::jsonb then
      perform private.invalid_input('enabled', 'no_change');
    end if;
    if not (private.setting('features.pricing') #>> '{}')::boolean then
      perform private.invalid_input('enabled', 'pricing_off');
    end if;
    if not (private.setting('features.wallet') #>> '{}')::boolean then
      perform private.invalid_input('enabled', 'wallet_off');
    end if;
    if exists (select 1 from private.wallet_invariant_breaks()) then
      perform private.invalid_input('enabled', 'invariants_red');
    end if;
  end if;
  -- Turning it off is never refused for being off already: the press is recorded and nothing else changes.
  if v_row.value is distinct from to_jsonb(p_enabled) then
    if not p_enabled then
      -- The ledger's lock first, so the count is of what the trigger returns.
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('wallet.wallet_ledger'));
      select count(*) into v_returned from wallet.wallet_holds as h where h.status <> 'settled';
    end if;
    update public.app_settings as s
    set value = to_jsonb(p_enabled), version = s.version + 1, updated_by = v_actor, reason = v_reason
    where s.key = 'wallet.enabled'
    returning s.version into v_version;
  end if;
  perform private.audit(v_actor, case when p_enabled then 'wallet.kill_switch_on' else 'wallet.kill_switch_off' end,
    'setting', 'wallet.enabled',
    jsonb_build_object('enabled', p_enabled, 'holds_returned', v_returned, 'version', v_version), v_reason);
  return jsonb_build_object('enabled', p_enabled, 'holds_returned', v_returned, 'version', v_version);
end;
$$;
revoke all on function public.admin_set_wallet_enabled(boolean, text, text) from public, anon, service_role;
grant execute on function public.admin_set_wallet_enabled(boolean, text, text) to authenticated;
comment on function public.admin_set_wallet_enabled(boolean, text, text) is
  'The kill switch of paid rides (03 §3.19, 06 §9.15): admin with MFA and a sign-in inside wallet.step_up_max_age, a 10-500 character reason, the typed words PAID RIDES ON or PAID RIDES OFF. On needs features.pricing, features.wallet and green wallet checks; off returns every open hold in the same transaction and is never refused for being off. Audits wallet.kill_switch_on or _off.';

-- 03 §3.19 step 5: every member whose held money comes back is told, one who blocked the admin too. private.emit is
-- as 20261225352100_b93_notification_preferences.sql left it, but for 'wallet.disabled' in that one list.
-- replaces: private.emit 20261225352100
create or replace function private.emit(
  p_event_type text, p_recipient_id uuid, p_ctx jsonb, p_dedupe_key text, p_not_before timestamptz default now(),
  p_push_key text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := (select auth.uid());
  v_entry constant jsonb := private.push_catalogue(p_event_type);
  v_ctx constant jsonb := coalesce(p_ctx, '{}');
  v_not_before timestamptz := coalesce(p_not_before, now());
  v_id uuid;
  v_quiet jsonb;
  v_local timestamp;
  v_start time;
  v_end time;
begin
  if v_entry is null then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'event_type', 'rule', 'catalogue')::text, hint = 'errors.invalid_input';
  end if;
  if p_recipient_id is null then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'recipient_id', 'rule', 'required')::text, hint = 'errors.invalid_input';
  end if;
  if not private.params_ok(v_ctx) then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'ctx', 'rule', 'params')::text, hint = 'errors.invalid_input';
  end if;
  if exists (select 1 from jsonb_object_keys(v_ctx) as k
    where lower(k) in ('lat', 'lng', 'lon', 'long', 'latitude', 'longitude', 'coord', 'coords', 'coordinates',
      'position', 'location', 'geom', 'geometry', 'point')) then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'ctx', 'rule', 'coordinate')::text, hint = 'errors.invalid_input';
  end if;
  -- DL-17: the push key names its operation and its recipient, and fits the outbox's dedupe_key.
  if p_push_key is not null then
    if char_length(p_push_key) > 200 then
      raise exception using errcode = 'PT400', message = 'invalid_input',
        detail = json_build_object('field', 'push_key', 'rule', 'length')::text, hint = 'errors.invalid_input';
    end if;
    if char_length(p_push_key) <= 37 or right(p_push_key, 37) <> ':' || p_recipient_id::text then
      raise exception using errcode = 'PT400', message = 'invalid_input',
        detail = json_build_object('field', 'push_key', 'rule', 'recipient')::text, hint = 'errors.invalid_input';
    end if;
  end if;
  -- Never to the actor about their own action. Never to a member who blocked the actor, except for news about the
  -- recipient's own trip (B36, 03 §1.7), for the return of their held money (B87, 03 §3.19 step 5) and for a staff alert: a staff member cannot mute those (06 §12), so an admin
  -- who blocked the member who filed a report, opened a dispute or granted a role still hears about it.
  if v_actor is not null and (v_actor = p_recipient_id or (
    p_event_type not in ('trip.route_changed', 'request.auto_withdrawn', 'wallet.disabled') and p_event_type not like 'staff.%'
    and exists (
      select 1 from public.blocks as b where b.blocker_id = p_recipient_id and b.blocked_id = v_actor))) then
    return;
  end if;

  insert into public.notifications (user_id, type, ctx, dedupe_key)
  values (p_recipient_id, p_event_type, private.trip_notice_ctx(p_event_type, v_ctx), p_dedupe_key)
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  if v_id is null then
    return; -- the same event again (03 RC-22)
  end if;
  perform private.broadcast('user:' || p_recipient_id::text, 'notification.created',
    jsonb_build_object('notification_id', v_id));

  -- No push to a member who asked to delete their account (B43, 03 §3.18): they are signed out, and the in-app notice above is
  -- all that is stored, unless a trip of theirs is running (then the driver is still told what happens on it).
  if not (v_entry ->> 'push')::boolean
    or not exists (select 1 from public.push_tokens as t where t.user_id = p_recipient_id)
    or (exists (select 1 from public.profile_private as pp
                where pp.user_id = p_recipient_id and pp.deletion_requested_at is not null)
        and not exists (select 1 from private.running_trips(p_recipient_id)))
    or private.push_muted(p_recipient_id, p_event_type, v_ctx) then -- B93: the inbox row stays, no push
    return;
  end if;
  if v_entry ->> 'priority' = 'low' then
    v_quiet := private.setting('notify.quiet_hours');
    v_start := (v_quiet ->> 'start')::time;
    v_end := (v_quiet ->> 'end')::time;
    v_local := v_not_before at time zone 'Asia/Beirut';
    if (v_start > v_end and (v_local::time >= v_start or v_local::time < v_end))
      or (v_start < v_end and v_local::time >= v_start and v_local::time < v_end) then
      v_not_before := ((v_local::date + case when v_start > v_end and v_local::time >= v_start then 1 else 0 end)
        + v_end) at time zone 'Asia/Beirut';
    end if;
  end if;
  -- One push per recipient per operation (DL-17): a second event under the same push key adds no outbox row.
  insert into private.notification_outbox (notification_id, recipient_id, event_type, generic_key, priority,
    dedupe_key, not_before, next_attempt_at)
  values (v_id, p_recipient_id, p_event_type, v_entry ->> 'generic_key', v_entry ->> 'priority',
    coalesce(p_push_key, p_dedupe_key, 'notification:' || v_id::text), v_not_before, v_not_before)
  on conflict (dedupe_key) do nothing;
  -- The push key was taken: this event joins a push an earlier event of the operation queued, so that push stands
  -- for several events, perhaps several trips. It is marked, and svc.outbox_claim then names no one trip's time.
  -- The same operation's own transaction queued the row, so it is still pending; a row already claimed stays as it is.
  if p_push_key is not null and not found then
    update private.notification_outbox as o set bulk = true
    where o.dedupe_key = p_push_key and not o.bulk and o.status in ('pending', 'failed');
  end if;
end;
$$;
revoke all on function private.emit(text, uuid, jsonb, text, timestamptz, text)
  from public, anon, authenticated, service_role;
