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
