-- B50 (design 08 V-10, §14.2): public.admin_list_search_flags(p_day), the members whose searches in one Beirut day
-- passed limits.search_flag_per_day (default 150). Counts only: the list reads the daily rate-limit counters, which hold no
-- search text, place or coordinate. Each read is audited (search_flag.view: the day and the ids returned). Who may execute it is the generated matrix (supabase/tests/rpc/admin_list_search_flags);
-- this file proves what it returns. Fictitious personas; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(29);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, false, false);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.list(p_code text, p_day text default 'null') returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, 'select public.admin_list_search_flags(' || p_day || ')')
$$;
-- One member's hits of one action on the Beirut day p_days from today (the counter rl_hit keeps).
create function pg_temp.hits(p_code text, p_action text, p_days int, p_hits int) returns void
language sql as $$
  insert into private.rate_limit_counters (action, subject, window_start, hits)
  values (p_action || '@86400', pg_temp.uid(p_code)::text,
    ((now() at time zone 'Asia/Beirut')::date + p_days)::timestamp at time zone 'Asia/Beirut', p_hits)
$$;

select is((select value from public.app_settings where key = 'limits.search_flag_per_day'), '150'::jsonb,
  'the setting limits.search_flag_per_day exists, default 150');
select is((select visibility::text from public.app_settings where key = 'limits.search_flag_per_day'), 'staff',
  'it is a staff setting');
-- 06 AC-16: a threshold of 1 would list up to 50 active members by name every day.
select is((select value_schema ->> 'minimum' from public.app_settings where key = 'limits.search_flag_per_day'), '50',
  'the setting has a minimum of 50');
select throws_ok($$update public.app_settings set value = '49' where key = 'limits.search_flag_per_day'$$, '23514', null,
  'a threshold under 50 is refused');

-- Today: ACC 151 (flagged), DRV 150 (not above), REQ 100 + 60 pin searches (flagged: both kinds count), MOD 200 (the caller
-- is left out). Yesterday: INV 400.
select pg_temp.hits('U-ACC', 'search_trips', 0, 151);
select pg_temp.hits('U-DRV', 'search_trips', 0, 150);
select pg_temp.hits('U-REQ', 'search_trips', 0, 100);
select pg_temp.hits('U-REQ', 'search_passenger_requests', 0, 60);
select pg_temp.hits('MOD', 'search_trips', 0, 200);
select pg_temp.hits('U-INV', 'search_trips', -1, 400);
select pg_temp.hits('U-PIN', 'request_create', 0, 999); -- another action: never counted

create temp table mod_list as select pg_temp.list('MOD') as dto;
select is((select dto -> 'threshold' from mod_list), '150'::jsonb, 'the answer names the threshold');
select is((select dto ->> 'day' from mod_list), ((now() at time zone 'Asia/Beirut')::date)::text, 'the day defaults to today in Beirut');
select is((select jsonb_agg(r ->> 'searches' order by o) from mod_list, jsonb_array_elements(dto -> 'rows') with ordinality as t (r, o)),
  '["160","151"]'::jsonb, 'two members are above 150, most searches first: 160 (both kinds added) then 151, not 150 and not the caller');
select is((select (dto -> 'rows' -> 0) - 'user_id' from mod_list),
  '{"display_name": "Jad Tannous", "searches": 160}'::jsonb, 'a row is the id, the name and the count, nothing else');
select is((select dto -> 'rows' -> 0 ->> 'user_id' from mod_list), pg_temp.uid('U-REQ')::text, 'the row names the member by id');
select is((select jsonb_array_length(pg_temp.list('MOD', '(now() at time zone ''Asia/Beirut'')::date - 1') -> 'rows')), 1,
  'yesterday has one flagged member');
select is((select pg_temp.list('ADM', '(now() at time zone ''Asia/Beirut'')::date - 1') -> 'rows' -> 0 ->> 'searches'), '400',
  'an admin reads the same: 400 yesterday');

update public.app_settings set value = '100' where key = 'limits.search_flag_per_day';
select is((select jsonb_array_length(pg_temp.list('MOD') -> 'rows')), 3,
  'a lower threshold (100) flags the member at 150 too, and the one at 151, and the one at 160');
update public.app_settings set value = '150' where key = 'limits.search_flag_per_day';

select is((select pg_temp.list('MOD', '(now() at time zone ''Asia/Beirut'')::date + 1') ->> 'message'), 'invalid_input',
  'a day in the future is invalid_input');
select is((select pg_temp.list('MOD', '(now() at time zone ''Asia/Beirut'')::date - 3') ->> 'message'), 'invalid_input',
  'a day more than 2 days back is invalid_input (the counters are purged after 48 hours, so it could only look clean)');
select pg_temp.hits('U-ACC', 'search_trips', -2, 200);
select private.job_purge_counters(now());
select is((select pg_temp.list('MOD', '(now() at time zone ''Asia/Beirut'')::date - 2') -> 'total'), '1',
  'after the nightly purge the day 2 days back is still there and lists its member');
select is((select pg_temp.list('MOD') -> 'total'), '2', 'and today is untouched by the purge');
select is((select pg_temp.list('MOD', '(now() at time zone ''Asia/Beirut'')::date - 1') -> 'total'), '1', 'and so is yesterday');
select is((select array_agg(c.column_name::text order by c.ordinal_position) from information_schema.columns as c
  where c.table_schema = 'private' and c.table_name = 'rate_limit_counters'),
  array['action', 'subject', 'window_start', 'hits'],
  'the counter table that feeds the flag holds only the action, the member, the day and the count: no search text, place or coordinate');
-- The cap: 52 more members, all at 300 today, are flagged with the two above (54 in all). Only 50 rows come back, and the
-- ties (all at 300) are broken by user id, so the 50 are the 50 lowest ids and the answer never depends on the plan.
insert into private.rate_limit_counters (action, subject, window_start, hits)
select 'search_trips@86400', md5('flag' || i)::uuid::text,
  ((now() at time zone 'Asia/Beirut')::date)::timestamp at time zone 'Asia/Beirut', 300
from generate_series(1, 52) as i;
create temp table capped_list as select pg_temp.list('MOD') as dto;
select is((select jsonb_array_length(dto -> 'rows') from capped_list), 50, 'at most 50 rows come back');
select is((select dto -> 'total' from capped_list), '54'::jsonb, 'and total still says how many are flagged (54)');
select is((select array_agg(r ->> 'user_id' order by o) from capped_list, jsonb_array_elements(dto -> 'rows') with ordinality as t (r, o)),
  (select array_agg(s order by s) from (select md5('flag' || i)::uuid::text as s from generate_series(1, 52) as i order by 1 limit 50) as x),
  'equal counts are ordered by user id: the 50 rows are the 50 lowest ids');
-- A real passenger-pin search is counted too: the driver of T1 (150 trip searches, not flagged) searches once and is above 150.
select pg_temp.run_as('U-DRV', 'select public.search_passenger_requests(''a2800000-0000-4000-8000-000000000001'')');
select is((select c.hits from private.rate_limit_counters as c where c.action = 'search_passenger_requests@86400'
  and c.subject = pg_temp.uid('U-DRV')::text and c.window_start = ((now() at time zone 'Asia/Beirut')::date)::timestamp at time zone 'Asia/Beirut'),
  1, 'a real search_passenger_requests call is counted in the daily counter');
select is((select pg_temp.list('MOD') -> 'total'), '55', 'and with it the driver (150 + 1) is flagged: 55 members in all');

-- Each read is one audit row, as admin_search_users writes: the day and the ids it returned, never the counts.
select count(*) as flags_before from private.audit_log where action = 'search_flag.view' \gset
create temp table audited_list as select pg_temp.list('MOD', '(now() at time zone ''Asia/Beirut'')::date - 1') as dto;
select is((select count(*) from private.audit_log where action = 'search_flag.view'), :flags_before::bigint + 1,
  'one read writes one audit row, search_flag.view');
select is((select a.actor_id from private.audit_log as a where a.action = 'search_flag.view' order by a.id desc limit 1), pg_temp.uid('MOD'),
  'the row names the moderator who read');
select is((select a.entity || ':' || a.entity_id from private.audit_log as a where a.action = 'search_flag.view' order by a.id desc limit 1),
  'search_flag:' || pg_temp.uid('MOD')::text, 'about the search flag list, filed under the reader (as user.search is)');
select is((select a.diff from private.audit_log as a where a.action = 'search_flag.view' order by a.id desc limit 1),
  jsonb_build_object('day', ((now() at time zone 'Asia/Beirut')::date - 1)::text,
    'result_ids', (select jsonb_agg(r -> 'user_id' order by o) from audited_list, jsonb_array_elements(dto -> 'rows') with ordinality as t (r, o))),
  'the row holds the day and the ids the read returned (yesterday: one member)');
select pg_temp.list('MOD', '(now() at time zone ''Asia/Beirut'')::date + 1');
select is((select count(*) from private.audit_log where action = 'search_flag.view'), :flags_before::bigint + 1,
  'a refused read (a day in the future) writes no row');
create temp table capped_read as select pg_temp.list('MOD') as dto;
select is((select a.diff -> 'result_ids' from private.audit_log as a where a.action = 'search_flag.view' order by a.id desc limit 1),
  (select jsonb_agg(r -> 'user_id' order by o) from capped_read, jsonb_array_elements(dto -> 'rows') with ordinality as t (r, o)),
  'a capped read lists exactly the 50 ids it returned, not the 55 flagged');

select * from finish();
rollback;
