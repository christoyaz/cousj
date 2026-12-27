-- B24 (27 Dec 2026; 03 §1.8): public.accept_legal_document, as created in 20261128090000_b24a_first_run.sql, with one line added: the
-- caller's profile_private row is locked before the consent.grant audit row. It used to write the audit row first and lock the row
-- later (private.complete_onboarding), while a sanction on the same member (admin_apply_sanction -> suspend_effects) updates the row and
-- then audits: each waited for the other (proved with two sessions, tools/races/b33-races.int.test.ts).
-- replaces: public.accept_legal_document 20261128090000
create or replace function public.accept_legal_document(p_kind text, p_version text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_kind public.legal_document_kind;
  v_id bigint;
begin
  perform private.assert_not_deleted(v_uid);
  if p_kind is null or p_kind not in ('charter', 'privacy_notice') then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'kind', 'rule', 'one_of')::text, hint = 'errors.invalid_input';
  end if;
  v_kind := p_kind::public.legal_document_kind;
  if p_version is null or p_version is distinct from private.legal_version(v_kind) then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'version', 'rule', 'stale_version')::text, hint = 'errors.invalid_input';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_uid));
  -- The member's private row before the audit row (03 §1.8: the audit chain is the last lock): private.complete_onboarding below locks it, and
  -- a sanction on this member (admin_apply_sanction) updates it and then audits, so audit-then-row here could deadlock with it.
  perform 1 from public.profile_private as pp where pp.user_id = v_uid for update;
  if (
    select c.action = 'grant' and c.text_version = p_version from public.consents as c
    where c.user_id = v_uid and c.purpose::text = p_kind
    order by c.created_at desc, c.id desc limit 1
  ) is not true then
    insert into public.consents (user_id, purpose, action, text_version, source)
    values (v_uid, p_kind::public.consent_purpose, 'grant', p_version, 'app')
    returning id into v_id;
    perform private.audit(v_uid, 'consent.grant', 'consent', v_id::text,
      jsonb_build_object('purpose', p_kind), null);
  end if;
  return jsonb_build_object('kind', p_kind, 'version', p_version,
    'onboarded', private.complete_onboarding(v_uid));
end;
$$;
revoke all on function public.accept_legal_document(text, text) from public, anon, service_role;
grant execute on function public.accept_legal_document(text, text) to authenticated;
comment on function public.accept_legal_document(text, text) is
  'B24, 03 §4.1: records the acceptance of the charter or the privacy notice at its current version (a consents row and a consent.grant audit row, once) and completes the first run; the caller''s private row is locked before the audit row (03 §1.8).';
