-- B40 (06 §12): a filed report tells the staff, staff.report_new, to moderators and admins who are no party. A report
-- about a staff member goes to the admins only, who alone can decide it (06 §5.3). Fictitious people only; rolled back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(12);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- U-PAST is a second moderator, U-PIN a second admin, for this file.
insert into public.user_roles (user_id, role, granted_by, reason) values
  (pg_temp.uid('U-PAST'), 'moderator', pg_temp.uid('ADM'), 'a second moderator for the report tests'),
  (pg_temp.uid('U-PIN'), 'admin', pg_temp.uid('ADM'), 'a second admin for the report tests');

insert into public.push_tokens (user_id, token, platform, app_version)
select pg_temp.uid(c), 'ExponentPushToken[b40-' || lower(c) || ']', 'android', '1.0.0'
from unnest(array['MOD', 'ADM', 'U-PAST', 'U-PIN']) as c;

create function pg_temp.rep(p_n int, p_reporter text, p_target text, p_status text default 'open') returns text
language plpgsql as $$
declare
  v_id constant text := format('a3900000-0000-4000-8000-0000000003%s', lpad(p_n::text, 2, '0'));
begin
  insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence, status,
    closed_at, closed_by, resolution_reason)
  values (v_id::uuid, pg_temp.uid(p_reporter), 'member', pg_temp.uid(p_target), 'harassment', 'chat',
    jsonb_build_object('schema', 1), p_status::public.report_status,
    case when p_status = 'dismissed' then now() end, case when p_status = 'dismissed' then pg_temp.uid('MOD') end,
    case when p_status = 'dismissed' then 'An earlier decision on this report.' end);
  return v_id;
end;
$$;

-- Who has the in-app notice of one report, as persona codes.
create function pg_temp.told(p_report text) returns text[]
language sql as $$
  select coalesce(array_agg(p.code order by p.code), '{}') from public.notifications as n
  join tests.personas as p on p.user_id = n.user_id
  where n.type = 'staff.report_new' and n.ctx = jsonb_build_object('report_id', p_report)
$$;

select pg_temp.rep(1, 'U-REQ', 'U-UNR');
select is(pg_temp.told('a3900000-0000-4000-8000-000000000301'), array['ADM', 'MOD', 'U-PAST', 'U-PIN'],
  'every moderator and admin is told of a new report, and nobody else');
select is((select count(*) from private.notification_outbox as o where o.event_type = 'staff.report_new'
    and o.generic_key = 'push.staff'), 4::bigint, 'each gets one generic staff push');

select pg_temp.rep(2, 'U-REQ', 'U-DRV');
select is((select count(*) from public.notifications as n where n.type = 'staff.report_new'), 8::bigint,
  'a second report has its own inbox row for each');
select is((select count(*) from private.notification_outbox as o where o.event_type = 'staff.report_new'), 4::bigint,
  'but at most one push per staff member in ten minutes (06 §12)');

select pg_temp.rep(3, 'MOD', 'U-UNR');
select is(pg_temp.told('a3900000-0000-4000-8000-000000000303'), array['ADM', 'U-PAST', 'U-PIN'],
  'the moderator who filed it is not told');

select pg_temp.rep(4, 'U-REQ', 'ADM');
select is(pg_temp.told('a3900000-0000-4000-8000-000000000304'), array['U-PIN'],
  'a report about a staff member goes to the other admins only, never to its target or a moderator');

-- A block between the reporter or a staff member and the reporter never hides the system's notice.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('MOD'), pg_temp.uid('U-REQ'));
select tests.authenticate_as('U-REQ');
reset role;
select pg_temp.rep(5, 'U-REQ', 'U-UNR');
select is(pg_temp.told('a3900000-0000-4000-8000-000000000305'), array['ADM', 'MOD', 'U-PAST', 'U-PIN'],
  'a block on the reporter does not hide the notice');
select is(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', pg_temp.uid('U-REQ')::text,
  'the caller''s claims are back afterwards');
select pg_catalog.set_config('request.jwt.claims', '', true);

select pg_temp.rep(6, 'U-REQ', 'U-UNR', 'dismissed');
select is(pg_temp.told('a3900000-0000-4000-8000-000000000306'), '{}'::text[], 'a row that is not open tells nobody');

-- A role whose holder is no longer in good standing gets nothing.
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-PAST');
select pg_temp.rep(7, 'U-REQ', 'U-UNR');
select is(pg_temp.told('a3900000-0000-4000-8000-000000000307'), array['ADM', 'MOD', 'U-PIN'],
  'a suspended staff member is not told');

-- The real path: create_report.
select pg_temp.uid('U-ACC') as acc, pg_temp.uid('U-DRV') as drv \gset
select tests.authenticate_as('U-ACC');
create temp table filed as select (public.create_report('member', :'drv', 'harassment', 'chat',
  null, false, gen_random_uuid()) ->> 'report_id') as id;
reset role;
select pg_catalog.set_config('request.jwt.claims', '', true);
select is(pg_temp.told((select id from filed)), array['ADM', 'MOD', 'U-PIN'], 'create_report tells the staff');
select ok(not exists (select 1 from public.notifications as n where n.type = 'staff.report_new'
  and n.user_id in (:'acc', :'drv')), 'neither side of the report');

select * from finish();
rollback;
