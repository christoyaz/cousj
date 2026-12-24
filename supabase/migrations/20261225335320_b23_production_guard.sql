-- B23 part 3 (design 02 §14.6): the production guard. One row for each thing a production database must not hold,
-- with how many of it there are; no row means the database passes. It only reads, and only the owner runs it (the
-- deploy checks on the host). The rule about a mock wallet account is not here: the wallet tables come with X6,
-- which adds it. p_settings false leaves out what deploy.sh writes (app.env, the allowed tenants): preflight.sh asks
-- before they are written, and a stale value must not stop the deploy that corrects it. plpgsql, not sql: a fresh
-- host creates this before Auth has made auth.identities. Forward-only.
create function private.production_guard(p_settings boolean default true)
returns table (rule text, found bigint)
language plpgsql
stable
set search_path = ''
as $$
begin
  return query
  with demo (tid) as (values ('11111111-1111-4111-8111-111111111111'))
  select c.rule, c.found
  from (
    select 'app_env' as rule,
      (p_settings and lower(btrim(coalesce(pg_catalog.current_setting('app.env', true), ''))) <> 'production')::int::bigint
        as found
    union all
    select 'timing_profile', count(*) from public.app_settings as s where s.key = 'profile' and s.value #>> '{}' = 'demo'
    union all
    select 'demo_profile', count(*) from public.profiles as p where p.is_demo
    union all
    -- By member; the domain is what follows the last @, as the sign-in hook reads it.
    select 'demo_domain', count(*) from (
      select i.user_id from auth.identities as i
      where lower(btrim(i.identity_data ->> 'email')) ~ '@([^@]*\.)?demo\.usj\.test$'
      union
      select l.user_id from private.identity_links as l
      where lower(btrim(l.email)) ~ '@([^@]*\.)?demo\.usj\.test$'
    ) as d
    union all
    -- The demo tenant: an identity of it, or a deployment that still lets it sign in.
    select 'demo_tenant',
      (select count(*) from (
        select l.user_id from private.identity_links as l, demo as d where lower(l.tid::text) = d.tid
        union
        select i.user_id from auth.identities as i, demo as d
        where lower(i.identity_data #>> '{custom_claims,tid}') = d.tid
      ) as u)
      + (select count(*) from demo as d
          where p_settings
            and position(d.tid in lower(coalesce(pg_catalog.current_setting('app.auth_allowed_tids', true), ''))) > 0)
    union all
    select 'keycloak_identity', count(*) from auth.identities as i where i.provider = 'keycloak'
  ) as c
  where c.found > 0
  order by c.rule;
end
$$;
revoke all on function private.production_guard(boolean) from public, anon, authenticated;
