-- B20 (design 06 §9.11 acceptance, §10; 08 §13.4 T-AUD-03): the audit catalogue and the functions that write the
-- trail agree. It reads the functions' source, so an RPC added later is covered without a new row here: an admin
-- RPC that may write (volatile) must call private.audit, and every catalogued action must have a writer.
begin;
select plan(6);
set local search_path = "$user", public, extensions;

create temp table fn as
  select n.nspname as schema, p.proname as name, p.provolatile::text as volatility, p.prosrc as src
  from pg_proc as p join pg_namespace as n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private', 'svc') and p.proname <> 'audit_catalogue';

-- 06 §10, the codes of the RPCs that exist: each names its code in its own body.
create temp table codes (rpc text, code text);
insert into codes values
  ('admin_grant_role', 'role.grant'), ('admin_revoke_role', 'role.revoke'), ('admin_whoami', 'console.access_denied'),
  ('admin_session_start', 'console.session_start'), ('admin_get_report', 'report.view'),
  ('admin_assign_report', 'report.assign'), ('admin_dismiss_report', 'report.dismiss'),
  ('admin_escalate_report', 'report.escalate'), ('admin_reopen_report', 'report.reopen'),
  ('admin_get_dispute', 'dispute.view'), ('admin_resolve_dispute', 'dispute.resolve'),
  ('admin_search_users', 'user.search'), ('admin_get_user', 'user.view'), ('admin_lift_sanction', 'moderation.lift'),
  ('admin_update_settings', 'settings.update'), ('admin_upsert_campus', 'campus.create'),
  ('admin_upsert_campus', 'campus.update'), ('admin_upsert_place', 'place.create'),
  ('admin_upsert_place', 'place.update'), ('admin_set_place_active', 'place.activate'),
  ('admin_set_place_active', 'place.deactivate'), ('admin_list_audit', 'audit.view'),
  ('admin_upsert_faculty', 'faculty.upsert'), ('admin_list_search_flags', 'search_flag.view'), ('admin_publish_legal_document', 'legal_document.publish'),
  ('admin_enter_fuel_price', 'fuel_price.enter'), ('admin_approve_fuel_price', 'fuel_price.approve'),
  ('admin_reject_fuel_price', 'fuel_price.reject'),
  ('admin_set_electricity_price', 'electricity_price.set'), ('admin_set_fx_rate', 'fx_rate.set'),
  ('admin_publish_pricing_settings', 'pricing.update');

select is_empty($$
  select c.rpc, c.code from codes as c
  where not exists (select 1 from fn where fn.schema = 'public' and fn.name = c.rpc
                    and strpos(fn.src, '''' || c.code || '''') > 0)
$$, 'every console RPC of 06 §10 writes its action code');

select is_empty($$
  select c.code from codes as c where not private.audit_catalogue() ? c.code
$$, 'and the catalogue holds each of them');

-- Reads with no code (06 §10 "—") that are not declared stable.
select is_empty($$
  select name from fn
  where schema = 'public' and starts_with(name, 'admin_') and volatility = 'v'
    and name not in ('admin_list_staff', 'admin_preview_sanction', 'admin_preview_seat_share')
    and strpos(src, 'private.audit(') = 0
$$, 'every admin RPC that may write is audited');

-- The reads left out above are volatile for a lock or a rate counter only. Their own bodies hold no write; a helper's write is not seen here.
select is_empty($$
  select name from fn
  where schema = 'public' and name in ('admin_list_staff', 'admin_preview_sanction', 'admin_preview_seat_share')
    and src ~* '\m(insert\s+into|delete\s+from|merge\s+into|truncate|update\s+(only\s+)?[a-z_"]+\.)'
$$, 'and no read left out writes a table in its own body');

-- The catalogue has no action without a writer. Built at run time or written outside a function: consent.* (first
-- run), the three sanction codes ('moderation.' || action) and the deployment's role.bootstrap.
select is_empty($$
  select k from jsonb_object_keys(private.audit_catalogue()) as k
  where k not in ('consent.grant', 'consent.withdraw', 'moderation.warn', 'moderation.suspend', 'moderation.ban',
                  'role.bootstrap')
    and not exists (select 1 from fn where strpos(fn.src, '''' || k || '''') > 0)
$$, 'every catalogued action has a function that writes it');

select ok(private.audit_catalogue() ? 'audit.view', 'reading the audit log is itself catalogued');

select * from finish();
rollback;
