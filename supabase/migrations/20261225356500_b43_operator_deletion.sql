-- B43 (08 §20.11; the PC manager under the student's delegation, 26 Dec 2026): a member who cannot sign in has a
-- deletion recorded by an operator on the server, through the same helper as the member's own request. No console
-- function, no API. Forward-only.
--
-- replaces: public.request_account_deletion 20261225341100

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "account.deletion_recorded_by_operator": {"fields": ["trips_cancelled", "seats_cancelled", "requests_cancelled", "ticket"], "reason": true}
    }'::jsonb)::text));
end;
$migration$;

-- What a request does, for the member's own call and for an operator's: ends what is ahead, sets the date once, signs
-- the member out and stops their pushes. The callers check who may ask and write their own audit row.
create function private.record_deletion_request(p_uid uuid, p_now timestamptz) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_before timestamptz;
  v_requested timestamptz;
  v_effects jsonb;
begin
  v_effects := private.deletion_effects(p_uid, p_now);
  select pp.deletion_requested_at into v_before from public.profile_private as pp where pp.user_id = p_uid;
  v_requested := coalesce(v_before, p_now);
  if v_before is null then
    update public.profile_private as pp set deletion_requested_at = v_requested where pp.user_id = p_uid;
    delete from auth.sessions as s where s.user_id = p_uid;
  end if;
  -- A signed-out member gets no push on that phone: with no trip running the tokens go and queued pushes are cancelled
  -- (private.emit refuses new ones either way); with a trip running they stay until a later request or the completion.
  if not exists (select 1 from private.running_trips(p_uid)) then
    delete from public.push_tokens as t where t.user_id = p_uid;
    update private.notification_outbox as o set status = 'cancelled', last_error = 'deletion', claimed_at = null
    where o.recipient_id = p_uid and o.status in ('pending', 'failed');
  end if;
  return jsonb_build_object('requested_at', v_requested, 'first', v_before is null, 'effects', v_effects);
end;
$$;
revoke all on function private.record_deletion_request(uuid, timestamptz) from public, anon, authenticated, service_role;

create or replace function public.request_account_deletion() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_done jsonb;
  v_requested timestamptz;
begin
  perform private.assert_not_deleted(v_uid);
  perform private.assert_recent_sso(pg_catalog.make_interval(mins => (private.setting('wallet.step_up_max_age') #>> '{}')::int));
  -- 06 §9: admins who can act must stay at least one (a scheduled account has no role effect, as has_role reads it); locked as
  -- admin_revoke_role locks them.
  perform 1 from public.user_roles as r where r.role = 'admin' order by r.user_id for update;
  if exists (select 1 from public.user_roles as r where r.user_id = v_uid and r.role = 'admin')
     and not exists (select 1 from public.user_roles as r where r.role = 'admin' and r.user_id <> v_uid
                       and private.has_role(r.user_id, 'admin')) then
    raise exception using errcode = 'PT409', message = 'last_admin', hint = 'errors.last_admin';
  end if;
  v_done := private.record_deletion_request(v_uid, now());
  v_requested := (v_done ->> 'requested_at')::timestamptz;
  if (v_done ->> 'first')::boolean then
    perform private.audit(v_uid, 'account.deletion_requested', 'user', v_uid::text, v_done -> 'effects');
  end if;
  return jsonb_build_object('requested_at', v_requested, 'due_at', private.deletion_due_at(v_requested),
    'blockers', private.deletion_blockers(v_uid));
end;
$$;
revoke all on function public.request_account_deletion() from public, anon, service_role;
grant execute on function public.request_account_deletion() to authenticated;
comment on function public.request_account_deletion() is
  'B43, 03 §3.18: asks to delete the caller''s account after a fresh sign-in; ends what the member has ahead, keeps a trip in progress, signs the member out, stops their pushes and schedules the deletion (due ten days later); answers {requested_at, due_at, blockers}.';

-- 08 §20.11: for a member who cannot sign in. Run on the server by an operator, never by the console or a client.
-- Without p_confirm = 'record' it does the work, reports it and undoes it.
create function private.operator_request_deletion(p_user_id uuid, p_reason text, p_ticket text, p_confirm text default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_done jsonb;
  v_answer jsonb;
begin
  if p_confirm is not null and p_confirm <> 'record' then
    perform private.invalid_input('confirm', 'value');
  end if;
  if coalesce(p_reason, '') !~ '[^[:space:]]' or length(p_reason) > 200 or not private.no_personal_data(p_reason) then
    perform private.invalid_input('reason', 'required');
  end if;
  if coalesce(p_ticket, '') !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$' or not private.no_personal_data(p_ticket) then
    perform private.invalid_input('ticket', 'format');
  end if;
  -- Locked as request_account_deletion and admin_revoke_role lock them: two requests never run side by side.
  perform 1 from public.user_roles as r where r.role = 'admin' order by r.user_id for update;
  if not exists (select 1 from public.profile_private as pp where pp.user_id = p_user_id) then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;
  perform private.assert_not_deleted(p_user_id);
  if exists (select 1 from public.user_roles as r where r.user_id = p_user_id) then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;
  begin
    v_done := private.record_deletion_request(p_user_id, now());
    if (v_done ->> 'first')::boolean then
      perform private.audit(null, 'account.deletion_recorded_by_operator', 'user', p_user_id::text,
        (v_done -> 'effects') || jsonb_build_object('ticket', p_ticket), p_reason);
    end if;
    v_answer := jsonb_build_object('recorded', p_confirm is not null,
        'already_requested', not (v_done ->> 'first')::boolean,
        'requested_at', v_done -> 'requested_at',
        'due_at', private.deletion_due_at((v_done ->> 'requested_at')::timestamptz),
        'blockers', private.deletion_blockers(p_user_id))
      || (v_done -> 'effects');
    if p_confirm is null then
      raise exception using errcode = 'CDRY0';
    end if;
  exception when sqlstate 'CDRY0' then
    null; -- Only the report was asked for: everything above is rolled back, the report stays.
  end;
  return v_answer;
end;
$$;
revoke all on function private.operator_request_deletion(uuid, text, text, text) from public, anon, authenticated, service_role;
comment on function private.operator_request_deletion(uuid, text, text, text) is
  '08 §20.11: an operator records a deletion on the server for a member who cannot sign in (runbook deletion-requests). Without confirm ''record'' it only reports.';
