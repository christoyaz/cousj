-- The staging wipe that comes before the demo seed (design 09 §4.6 and §5.7; B23 staging reset, part 1). The host
-- script of the next part (infra/scripts/demo-reset.sh) runs it as the database's own supabase_admin, in ONE transaction with the load of
-- `node tools/seed/seed.ts --no-transaction`: if the load fails, nothing here is kept. Never run by hand against
-- anything but staging, and never on production: the first statement refuses unless the database says it is staging.
--
-- What it empties: every member-owned table of the schemas we own (public, private, svc, wallet), and the sign-in
-- data of GoTrue: auth.users, every auth table that reaches it by a foreign key (identities, sessions, tokens, MFA),
-- and the three that hold sign-in traces without a foreign key (audit_log_entries: e-mail and IP; flow_state: provider
-- tokens; saml_relay_states). Not touched: the files of the storage buckets (the exports a member asked for stay on
-- disk; the script of part 2 empties that bucket through the Storage API), Vault, Realtime, cron, the migrations.
-- What it keeps (the KEEP list below): the reference and configuration data a reset must not lose, because the
-- demo seed does not rebuild them: the campuses, the holiday calendar, the settings (feature flags and the demo
-- profile are set by an admin in the console, 09 §10.2), the faculties, the published legal texts, the places, the car
-- models, the X3 price tables and rules, the job log and the route cache. A table that is in neither list is emptied, so a
-- member's data can never survive a reset; a configuration table added later must be put in KEEP, or its rows go (tools/seed/demo-wipe.int.test.ts
-- pins the list, and fails on a KEEP name that no longer exists). A kept table's `created_by` / `updated_by` that
-- points at a member is set to null first (the member is gone); a NOT NULL one stops the reset.
--
-- Why it can empty append-only tables (audit_log, consents, moderation_actions...): their triggers refuse
-- update, delete and truncate for everyone (02 DM-12). Here the session role is `replica` while the rows are
-- deleted, which skips user triggers and foreign-key checks (so no order of tables matters), and is put back to
-- `origin` before the load, so the load runs under every trigger and constraint as a member's request would. It
-- deletes rather than truncates because TRUNCATE refuses a table that a kept table points at, whatever its data.
-- Only an admin role (supabase_admin, or postgres on this image) can set the role, a member's role cannot: it is the
-- reason this file runs as supabase_admin, and it never leaves the transaction (`set local`).
--
-- Fails closed: any error rolls the whole transaction back, with staging as it was, when it runs inside `begin;` with
-- psql's ON_ERROR_STOP (the host script does both). Run any other way, the checks inside the block below stop it
-- anyway: it refuses unless app.env is staging and the session role is `replica` (which `set local` gives only inside
-- a transaction block), so a missing `begin` or a skipped first error deletes nothing.

do $guard$
begin
  if coalesce(current_setting('app.env', true), '') <> 'staging' then
    raise exception 'demo wipe refused: app.env is %, not staging', coalesce(nullif(current_setting('app.env', true), ''), '(unset)');
  end if;
end
$guard$;

set local lock_timeout = '20s';
set local statement_timeout = '120s';
set local session_replication_role = replica;

do $wipe$
declare
  c_keep constant text[] := array[
    'public.app_settings', 'public.campuses', 'public.faculties', 'public.holidays', 'public.legal_documents',
    'public.places', 'public.vehicle_models', 'public.fuel_prices', 'public.electricity_prices', 'public.fx_rates',
    'public.pricing_settings', 'private.job_runs', 'private.route_cache', 'private.host_status'
  ];
  v_missing text;
  v_list text;
  v_fk record;
begin
  -- The guard again, inside the block that deletes: a caller that did not stop at the first statement's error
  -- (no ON_ERROR_STOP, or ON_ERROR_ROLLBACK) must not get here on another environment or outside a transaction.
  if coalesce(current_setting('app.env', true), '') <> 'staging' then
    raise exception 'demo wipe refused: app.env is not staging';
  end if;
  if current_setting('session_replication_role') <> 'replica' then
    raise exception 'demo wipe refused: not inside a transaction that set session_replication_role (run it after begin)';
  end if;

  select string_agg(k, ', ') into v_missing
  from unnest(c_keep) as k
  where to_regclass(k) is null;
  if v_missing is not null then
    raise exception 'demo wipe refused: the KEEP list names a table that does not exist: %', v_missing;
  end if;

  drop table if exists pg_temp.demo_wipe_oids;
  create temporary table pg_temp.demo_wipe_oids on commit drop as
  with recursive reach(oid) as (
    select 'auth.users'::regclass::oid
    union
    select c.conrelid
    from pg_catalog.pg_constraint as c
    join reach on reach.oid = c.confrelid
    where c.contype = 'f'
  )
  select c.oid
  from pg_catalog.pg_class as c
  join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p')
    and not c.relispartition
    and n.nspname in ('public', 'private', 'svc', 'wallet')
    and format('%s.%s', n.nspname, c.relname) <> all (c_keep)
  union
  select r.oid
  from reach as r
  join pg_catalog.pg_class as c on c.oid = r.oid
  join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
  where n.nspname = 'auth' and c.relkind in ('r', 'p') and not c.relispartition
  union
  select c.oid
  from pg_catalog.pg_class as c
  join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
  where n.nspname = 'auth' and c.relname in ('audit_log_entries', 'flow_state', 'saml_relay_states')
    and c.relkind in ('r', 'p') and not c.relispartition;

  -- No writer may slip a row in between the deletes: `replica` skips cascades and foreign-key checks, so a row
  -- inserted while the parent is deleted would be left pointing at nothing. Writers (row exclusive) wait here, up to
  -- lock_timeout, and a writer already running is waited for. SHARE ROW EXCLUSIVE lets readers carry on.
  for v_list in
    select format('%I.%I', n.nspname, c.relname)
    from pg_catalog.pg_class as c
    join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
    where c.oid in (select oid from pg_temp.demo_wipe_oids)
       or c.oid in (select c2.conrelid from pg_catalog.pg_constraint as c2
                    where c2.contype = 'f' and c2.confrelid in (select oid from pg_temp.demo_wipe_oids))
    order by 1
  loop
    execute 'lock table ' || v_list || ' in share row exclusive mode';
  end loop;

  -- A kept table with a pointer made of several columns cannot be cleared one column at a time: stop.
  select string_agg(c.conrelid::regclass::text || '(' || c.conname || ')', ', ') into v_missing
  from pg_catalog.pg_constraint as c
  join pg_catalog.pg_class as t on t.oid = c.conrelid
  join pg_catalog.pg_namespace as tn on tn.oid = t.relnamespace
  where c.contype = 'f' and array_length(c.conkey, 1) > 1
    and tn.nspname in ('public', 'private', 'svc', 'wallet')
    and c.conrelid not in (select oid from pg_temp.demo_wipe_oids)
    and c.confrelid in (select oid from pg_temp.demo_wipe_oids);
  if v_missing is not null then
    raise exception 'demo wipe refused: a kept table has a several-column foreign key to a wiped one: %', v_missing;
  end if;

  -- The kept tables' pointers at members that are about to go.
  for v_fk in
    select c.conrelid::regclass::text as tbl, a.attname as col
    from pg_catalog.pg_constraint as c
    join pg_catalog.pg_attribute as a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    join pg_catalog.pg_class as t on t.oid = c.conrelid
    join pg_catalog.pg_namespace as tn on tn.oid = t.relnamespace
    where c.contype = 'f'
      and tn.nspname in ('public', 'private', 'svc', 'wallet')
      and array_length(c.conkey, 1) = 1
      and c.conrelid in (select oid from pg_temp.demo_wipe_oids) is not true
      and c.confrelid in (select oid from pg_temp.demo_wipe_oids)
  loop
    execute format('update %s set %I = null where %I is not null', v_fk.tbl, v_fk.col, v_fk.col);
  end loop;

  for v_list in
    select format('%I.%I', n.nspname, c.relname)
    from pg_temp.demo_wipe_oids as w
    join pg_catalog.pg_class as c on c.oid = w.oid
    join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
    order by 1
  loop
    execute 'delete from ' || v_list;
  end loop;
end
$wipe$;

set local session_replication_role = origin;
