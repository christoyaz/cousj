-- B40: rule B8 of the Before User Created hook, repeated at C3 of the Custom Access Token hook (08 §5.5, §13.3;
-- T-HOOK-BUC-08). An identity whose keyed hash is in
-- private.banned_subjects cannot create an account, so a ban survives deleting the account and signing up again.
-- A row stands for as long as the ban does (admin_lift_sanction deletes it). The other rules of both functions are B09's,
-- unchanged, and the grants are B09's, stated again.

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
revoke all on function private.hook_before_user_created(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.hook_before_user_created(jsonb) to supabase_auth_admin;

create or replace function private.hook_custom_access_token(event jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  c_refused constant jsonb := '{"error": {"http_code": 403, "message": "not_eligible"}}'::jsonb;
  v_uid uuid;
  v_claims jsonb := event -> 'claims';
  v_session uuid;
  v_count int;
  v_provider text;
  v_data jsonb;
  v_cc jsonb;
  v_link private.identity_links;
  v_status public.account_status;
  v_created timestamptz;
  v_name text;
  v_first text;
  v_last text;
  v_badge public.member_badge;
  v_source public.badge_source;
  v_priv jsonb;
  v_hash bytea;
begin
  v_uid := (event ->> 'user_id')::uuid;
  v_session := (v_claims ->> 'session_id')::uuid;
  -- C1
  select count(*)::int into v_count from auth.identities as i where i.user_id = v_uid;
  if v_count <> 1 then
    raise log 'cousj.auth.refused hook=custom_access_token rule=C1';
    return c_refused;
  end if;
  select i.provider, i.identity_data into v_provider, v_data from auth.identities as i where i.user_id = v_uid;
  if not private.auth_allowed('app.auth_allowed_providers', v_provider) then
    raise log 'cousj.auth.refused hook=custom_access_token rule=C1 provider=%', v_provider;
    return c_refused;
  end if;
  -- C2
  v_cc := v_data -> 'custom_claims';
  if not private.claims_eligible(v_cc) then
    raise log 'cousj.auth.refused hook=custom_access_token rule=C2 provider=%', v_provider;
    return c_refused;
  end if;
  -- C3
  select * into v_link from private.identity_links as l where l.user_id = v_uid;
  if not found then
    -- B6 and B7 again at the first provisioning: an account created before the Before User Created hook
    -- existed (the B08a review R2-2) never passed them (08 §5.5 C3, amended by B09).
    if not private.auth_allowed('app.auth_allowed_email_domains', substring(v_data ->> 'email' from '@([^@]*)$')) then
      raise log 'cousj.auth.refused hook=custom_access_token rule=C3/B6 provider=%', v_provider;
      return c_refused;
    end if;
    if (v_cc -> 'xms_edov') is distinct from 'true'::jsonb then
      raise log 'cousj.auth.refused hook=custom_access_token rule=C3/B7 provider=%', v_provider;
      return c_refused;
    end if;
    -- B8 again: the sign-up hook looks for an account before GoTrue creates it, so an account deleted between
    -- the two lets one through unchecked. Same order and key rule as above.
    if exists (select 1 from private.banned_subjects) then
      v_hash := private.subject_hash((v_cc ->> 'tid')::uuid, (v_cc ->> 'oid')::uuid);
      if exists (select 1 from private.banned_subjects as b where b.subject_hash = v_hash) then
        raise log 'cousj.auth.refused hook=custom_access_token rule=C3/B8 provider=%', v_provider;
        return c_refused;
      end if;
    end if;
    v_name := private.clean_name(coalesce(v_data ->> 'name', v_data ->> 'full_name'));
    v_first := coalesce(private.clean_name(coalesce(v_data ->> 'given_name', v_cc ->> 'given_name')),
      private.clean_name(split_part(v_name, ' ', 1)), '.');
    v_last := coalesce(private.clean_name(coalesce(v_data ->> 'family_name', v_cc ->> 'family_name')),
      private.clean_name(substr(v_name, char_length(split_part(v_name, ' ', 1)) + 2)), '.');
    -- 08 §5.2: the member role, kept for console totals only: the IdP's app role, else the e-mail domain
    -- of the students (net.usj.edu.lb, and its demo mirror net.demo.usj.test, 01 §8.1), else unknown.
    select r.value::public.member_badge into v_badge
    from jsonb_array_elements_text(case when jsonb_typeof(v_cc -> 'roles') = 'array' then v_cc -> 'roles' else '[]' end)
      with ordinality as r (value, n)
    where r.value in ('student', 'teacher', 'psg')
    order by r.n
    limit 1;
    if v_badge is not null then
      v_source := 'idp_role';
    elsif lower(split_part(v_data ->> 'email', '@', 2)) in ('net.usj.edu.lb', 'net.demo.usj.test') then
      v_badge := 'student';
      v_source := 'email_domain';
    end if;
    insert into public.profiles (id, first_name, last_name, badge) values (v_uid, v_first, v_last, v_badge);
    insert into public.profile_private (user_id, badge_source) values (v_uid, v_source);
    insert into private.identity_links (user_id, provider, issuer, tid, oid, email)
    values (v_uid, v_provider, coalesce(v_data ->> 'iss', ''), (v_cc ->> 'tid')::uuid, (v_cc ->> 'oid')::uuid,
      v_data ->> 'email');
  elsif v_link.provider is distinct from v_provider
     or v_link.tid is distinct from (v_cc ->> 'tid')::uuid
     or v_link.oid is distinct from (v_cc ->> 'oid')::uuid then
    raise log 'cousj.auth.refused hook=custom_access_token rule=C3 provider=%', v_provider;
    return c_refused;
  end if;
  -- C5
  select s.created_at into v_created from auth.sessions as s where s.id = v_session and s.user_id = v_uid;
  if v_created is null or now() - v_created > interval '30 days' then
    return '{"error": {"http_code": 401, "message": "reauth_required"}}'::jsonb;
  end if;
  -- C6
  select pp.account_status into v_status from public.profile_private as pp where pp.user_id = v_uid;
  if v_status is null or v_status = 'deleting' then
    return '{"error": {"http_code": 403, "message": "account_inactive"}}'::jsonb;
  end if;
  -- C4: an allow-list. Only an IdP sign-in ('oauth', what GoTrue sends for the app's PKCE sign-in) is an
  -- SSO for step-up (08 §5.9); an MFA verify, a refresh or an event without a method sets no SSO time.
  if (event ->> 'authentication_method') = 'oauth' then
    update private.identity_links set last_sso_at = now() where user_id = v_uid;
    insert into private.session_sso (session_id, user_id, sso_at) values (v_session, v_uid, now())
    on conflict (session_id) do update set sso_at = excluded.sso_at where private.session_sso.user_id = excluded.user_id;
  end if;
  -- C7
  select coalesce(jsonb_agg(ur.role::text order by ur.role), '[]') into v_priv
  from public.user_roles as ur where ur.user_id = v_uid and v_status = 'active';
  return jsonb_build_object('claims', v_claims || jsonb_build_object('app_status', v_status::text, 'app_priv', v_priv));
exception when others then
  raise log 'cousj.auth.refused hook=custom_access_token rule=error sqlstate=%', sqlstate;
  return c_refused;
end;
$$;
revoke all on function private.hook_custom_access_token(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.hook_custom_access_token(jsonb) to supabase_auth_admin;
