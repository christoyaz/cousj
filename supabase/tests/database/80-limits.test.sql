-- B47, design 08 §14.2: every row of the limits table, walked. Each limit that has a feature is a settings row with
-- the design's default, read by the function that enforces it; a row whose feature is not built (photo uploads,
-- top-ups, withdrawals: X1, X6) has neither, so building it without its limit turns this file red. The refusals
-- themselves are proved beside each feature (search 21, pin search 53, pins 40, requests 24, invites 58, publish 19
-- and 55, edits 38, messages 36, reports 39, blocks 40, contests 39 and 74, export 51, live starts 48, push tokens
-- 13, consents 14); 24 and 58-invites-limits are PT-RATE-03's request and invite floods. PT-RATE-01 and 02 run over
-- HTTP in tools/pentest/rate. The last part is V-10's search volume flag. tools/db/limits-table.test.ts keeps the keys
-- below equal to the design's table. Fictitious personas only; everything rolls back.
-- covers: public.admin_list_search_flags
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(96);
set local search_path = "$user", public, extensions;

-- The design's table: the key, its default, and the function that reads it.
create temp table design (key text primary key, value jsonb not null, reader text not null);
insert into design values
  ('limits.search_per_10min', '60', 'search_trips'),
  ('limits.search_per_day', '400', 'search_trips'),
  ('limits.search_flag_per_day', '150', 'admin_list_search_flags'),
  ('limits.pin_search_per_10min', '30', 'search_passenger_requests'),
  ('limits.pin_search_per_day', '200', 'search_passenger_requests'),
  ('pin.max_open_per_passenger', '5', 'create_passenger_request'),
  ('pin.max_created_per_day', '10', 'create_passenger_request'),
  ('request.max_pending_per_passenger', '5', 'create_ride_request'),
  ('request.max_created_per_day', '20', 'create_ride_request'),
  ('invite.max_pending_per_trip', '8', 'create_invite'),
  ('invite.max_created_per_day', '20', 'create_invite'),
  ('limits.trips_per_day', '10', 'publish_trip'),
  ('limits.trip_edits_per_day', '10', 'update_trip'),
  ('chat.max_per_minute', '30', 'send_message'),
  ('limits.messages_per_day', '300', 'send_message'),
  ('limits.reports_per_day', '10', 'create_report'),
  ('limits.blocks_per_day', '50', 'block_user'),
  ('limits.contests_per_week', '5', 'open_contest'),
  ('limits.exports_per_day', '1', 'request_data_export'),
  ('limits.live_starts_per_trip', '5', 'start_live_session'),
  ('limits.push_tokens_per_day', '10', 'register_push_token'),
  ('limits.consents_per_day', '20', 'record_consent');

select is((select s.value from public.app_settings as s where s.key = d.key), d.value,
  d.key || ' is seeded with the design''s default') from design as d order by d.key;
select is((select s.visibility::text || ':' || s.editable from public.app_settings as s where s.key = d.key),
  'staff:true', d.key || ' is a staff setting an admin can edit') from design as d order by d.key;
select ok((select s.value_schema ->> 'type' = 'integer' and s.value_schema ? 'minimum' and s.value_schema ? 'maximum'
    from public.app_settings as s where s.key = d.key), d.key || ' is an integer with bounds')
from design as d order by d.key;
select ok(exists (select 1 from pg_catalog.pg_proc as p
    where p.pronamespace = 'public'::regnamespace and p.proname = d.reader
      and p.prosrc like '%''' || d.key || '''%'), d.reader || ' reads ' || d.key)
from design as d order by d.key;

-- The rows whose features are not built (08 §14.2: X1 photo uploads, X6 top-ups and withdrawals).
select is((select count(*)::int from public.app_settings as s
    where s.key in ('limits.uploads_per_day', 'limits.topups_per_day', 'limits.withdrawals_per_day')), 0,
  'no upload, top-up or withdrawal limit yet');
select is((select string_agg(p.proname, ',') from pg_catalog.pg_proc as p
    where p.pronamespace = 'public'::regnamespace and p.proname ~ '(upload|photo|top_?up|withdrawal)'), null,
  'and no upload, top-up or withdrawal call to limit: add the limit with the call');

-- V-10 (08 §9, §14.2; PT-RATE-02): a member past limits.search_flag_per_day searches in a Beirut day, trip and pin
-- searches together, is listed for a moderator: a count, never a coordinate.
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.flags(p_code text) returns text
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    select public.admin_list_search_flags() into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := to_jsonb(v_state || ':' || v_message);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v::text;
end;
$$;
create function pg_temp.count(p_code text, p_action text, p_hits integer, p_days_ago integer default 0)
returns void language sql as $$
  insert into private.rate_limit_counters (action, subject, window_start, hits)
  values (p_action || '@86400', pg_temp.uid(p_code)::text,
    (((now() at time zone 'Asia/Beirut')::date - p_days_ago)::timestamp at time zone 'Asia/Beirut'), p_hits)
$$;
delete from private.rate_limit_counters;

select is(pg_temp.flags('MOD')::jsonb, '{"threshold": 150, "members": []}'::jsonb, 'nobody searched: no flag');
select pg_temp.count('U-ACC', 'search_trips', 150);
select is(pg_temp.flags('MOD')::jsonb -> 'members', '[]'::jsonb, '150 searches, the threshold itself: no flag');
select pg_temp.count('U-UNR', 'search_trips', 100);
select pg_temp.count('U-UNR', 'search_passenger_requests', 51);
select pg_temp.count('U-REQ', 'search_trips', 151, 1);
select pg_temp.count('U-CXL', 'create_report', 500);
select is(pg_temp.flags('ADM')::jsonb -> 'members', jsonb_build_array(
    jsonb_build_object('user_id', pg_temp.uid('U-UNR'), 'day', (now() at time zone 'Asia/Beirut')::date,
      'searches', 151),
    jsonb_build_object('user_id', pg_temp.uid('U-REQ'), 'day', (now() at time zone 'Asia/Beirut')::date - 1,
      'searches', 151)),
  'trip and pin searches add up; newest day first; other actions are not searches');
select is(pg_temp.flags('U-DRV'), '"PT403:forbidden"', 'a member is refused');
select matches(tests.call_as('MOD', $$select public.admin_list_search_flags()$$, false, true),
  '^PT[0-9]{3}:mfa_required$', 'a moderator without MFA is refused');
select is(has_function_privilege('anon', 'public.admin_list_search_flags()', 'execute'), false,
  'anon may not execute it');

select * from finish();
rollback;
