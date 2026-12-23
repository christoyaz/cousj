-- B40: rule B8 of the Before User Created hook (08 §5.5, §13.3; T-HOOK-BUC-08). An identity whose keyed hash is in
-- private.banned_subjects cannot create an account, so a ban survives deleting the account and signing up again.
-- A row stands for as long as the ban does (admin_lift_sanction deletes it). The other rules are B09's,
-- unchanged; the grants stay (create or replace keeps them).

create or replace function private.hook_before_user_created(event jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user constant jsonb := event -> 'user';
  v_claims constant jsonb := v_user -> 'user_metadata' -> 'custom_claims';
  v_provider constant text := v_user -> 'app_metadata' ->> 'provider';
  v_rule text;
  v_hash bytea;
begin
  v_rule := case
    when jsonb_typeof(v_user) is distinct from 'object' then 'B0'
    when not private.auth_allowed('app.auth_allowed_providers', v_provider) then 'B1'
    when coalesce(jsonb_array_length(case when jsonb_typeof(v_user -> 'identities') = 'array' then v_user -> 'identities' end), 0) > 1
      or (v_user ? 'identities' and jsonb_typeof(v_user -> 'identities') <> 'array') then 'B2'
    when not private.auth_allowed('app.auth_allowed_tids', v_claims ->> 'tid') then 'B3'
    when not coalesce(v_claims ->> 'oid' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', false) then 'B4'
    when not coalesce(v_claims -> 'acct' in ('0'::jsonb, '"0"'::jsonb), false) then 'B5'
    when not private.auth_allowed('app.auth_allowed_email_domains', substring(v_user ->> 'email' from '@([^@]*)$')) then 'B6'
    when (v_claims -> 'xms_edov') is distinct from 'true'::jsonb then 'B7'
  end;
  -- B8. With no ban standing there is nothing to look up, so no key is needed (a ban cannot be written without
  -- one). With a ban standing, a missing key raises and the handler below refuses (fails closed). The hash is
  -- computed by its own statement: inside the query, the planner would call subject_hash even on an empty list.
  if v_rule is null and exists (select 1 from private.banned_subjects) then
    v_hash := private.subject_hash((v_claims ->> 'tid')::uuid, (v_claims ->> 'oid')::uuid);
    if exists (select 1 from private.banned_subjects as b where b.subject_hash = v_hash) then
      v_rule := 'B8';
    end if;
  end if;
  -- B9
  if v_rule is null and exists (select 1 from private.identity_links as l
                                where l.tid = (v_claims ->> 'tid')::uuid and l.oid = (v_claims ->> 'oid')::uuid) then
    v_rule := 'B9';
  end if;
  if v_rule is null then
    return '{}'::jsonb;
  end if;
  raise log 'cousj.auth.refused hook=before_user_created rule=% provider=%', v_rule, coalesce(v_provider, '-');
  return '{"error": {"http_code": 403, "message": "not_eligible"}}'::jsonb;
exception when others then
  raise log 'cousj.auth.refused hook=before_user_created rule=error sqlstate=%', sqlstate;
  return '{"error": {"http_code": 403, "message": "not_eligible"}}'::jsonb;
end;
$$;
