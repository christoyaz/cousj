-- B43 part 1b (design 03 §3.18, §3.20; the coordinator's ask of 23 Dec 2026): a member who asked to delete their account is
-- signed out, so their phone must not keep getting pushes for the ten days. (1) request_account_deletion, as in
-- b43_account_deletion_request.sql, also deletes the member's push tokens and cancels their queued pushes when no trip of
-- theirs is running (with one running they stay: the driver mid-trip is still told what happens on that trip; a later request
-- clears them). (2) private.emit queues no push for a scheduled member unless a trip of theirs runs; the in-app notice is still stored (that
-- condition is in b41_staff_alert_block.sql, which re-creates private.emit once for both rules). (3) svc.outbox_claim cancels, instead of claiming, a due push of such a member
-- once no trip of theirs runs. The goodbye is a screen, never a push. The completion part deletes the
-- tokens for good.

create or replace function public.request_account_deletion() returns jsonb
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
  -- 06 §9: admins who can act must stay at least one (a scheduled account has no role effect, as has_role reads it); locked as
  -- admin_revoke_role locks them.
  perform 1 from public.user_roles as r where r.role = 'admin' order by r.user_id for update;
  if exists (select 1 from public.user_roles as r where r.user_id = v_uid and r.role = 'admin')
     and not exists (select 1 from public.user_roles as r where r.role = 'admin' and r.user_id <> v_uid
                       and private.has_role(r.user_id, 'admin')) then
    raise exception using errcode = 'PT409', message = 'last_admin', hint = 'errors.last_admin';
  end if;
  v_effects := private.deletion_effects(v_uid, v_now);
  select pp.deletion_requested_at into v_before from public.profile_private as pp where pp.user_id = v_uid;
  v_requested := coalesce(v_before, v_now);
  if v_before is null then
    update public.profile_private as pp set deletion_requested_at = v_requested where pp.user_id = v_uid;
    delete from auth.sessions as s where s.user_id = v_uid;
    perform private.audit(v_uid, 'account.deletion_requested', 'user', v_uid::text, v_effects);
  end if;
  -- A signed-out member gets no push on that phone: with no trip running the tokens go and queued pushes are cancelled
  -- (private.emit refuses new ones either way); with a trip running they stay until a later request or the completion.
  if not exists (select 1 from private.running_trips(v_uid)) then
    delete from public.push_tokens as t where t.user_id = v_uid;
    update private.notification_outbox as o set status = 'cancelled', last_error = 'deletion', claimed_at = null
    where o.recipient_id = v_uid and o.status in ('pending', 'failed');
  end if;
  return jsonb_build_object('requested_at', v_requested, 'due_at', private.deletion_due_at(v_requested),
    'blockers', private.deletion_blockers(v_uid));
end;
$$;
revoke all on function public.request_account_deletion() from public, anon, service_role;
grant execute on function public.request_account_deletion() to authenticated;
comment on function public.request_account_deletion() is
  'B43, 03 §3.18: asks to delete the caller''s account after a fresh sign-in; ends what the member has ahead, keeps a trip in progress, signs the member out, stops their pushes and schedules the deletion (due ten days later); answers {requested_at, due_at, blockers}.';

-- svc.outbox_claim (b13a_push_outbox.sql) as it was, but a due push of a member with a deletion scheduled and no trip running is
-- cancelled instead of claimed: a push queued during their last trip, or left in flight, must not go out once it is over (and a
-- token re-registered by a still-valid access token must not revive it).
create or replace function svc.outbox_claim(p_batch integer) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v jsonb;
begin
  if p_batch is null or p_batch < 1 or p_batch > 100 then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'batch', 'rule', 'range')::text, hint = 'errors.invalid_input';
  end if;
  update private.notification_outbox as o set status = 'cancelled', claimed_at = null,
    last_error = case when exists (select 1 from public.push_tokens as t where t.user_id = o.recipient_id) then 'deletion' else 'no_token' end
  where o.id in (
    select d.id from private.notification_outbox as d
    where d.status in ('pending', 'failed') and d.not_before <= now() and d.next_attempt_at <= now()
      and (not exists (select 1 from public.push_tokens as t where t.user_id = d.recipient_id)
           or (exists (select 1 from public.profile_private as pp
                       where pp.user_id = d.recipient_id and pp.deletion_requested_at is not null)
               and not exists (select 1 from private.running_trips(d.recipient_id))))
    for update skip locked);
  with due as (
    select d.id from private.notification_outbox as d
    where d.status in ('pending', 'failed') and d.not_before <= now() and d.next_attempt_at <= now()
    order by d.next_attempt_at, d.id
    limit p_batch
    for update skip locked
  ), claimed as (
    update private.notification_outbox as o
    set status = 'sending', attempts = o.attempts + 1, claimed_at = now()
    from due where o.id = due.id
    returning o.id, o.attempts, o.notification_id, o.recipient_id, o.event_type, o.generic_key, o.priority,
      o.collapse_key
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'attempt', c.attempts, 'notification_id', c.notification_id, 'type', c.event_type,
      'generic_key', c.generic_key,
      'priority', c.priority, 'collapse_key', c.collapse_key, 'deep_link', n.deep_link,
      'tokens', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'token', t.token) order by t.id), '[]')
        from public.push_tokens as t where t.user_id = c.recipient_id))
    order by c.id), '[]')
  into v
  from claimed as c join public.notifications as n on n.id = c.notification_id;
  return v;
end;
$$;
revoke all on function svc.outbox_claim(integer) from public, anon, authenticated;
grant execute on function svc.outbox_claim(integer) to service_role;
comment on function svc.outbox_claim(integer) is
  'B13a, 03 §3.20: notify-dispatch claims up to 100 due outbox rows (sending, attempts + 1), with their tokens; B43: a due push of a member with a deletion scheduled and no trip running is cancelled, not claimed.';
