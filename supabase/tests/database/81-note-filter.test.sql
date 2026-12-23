-- B39 (c), the word filter on request and invite notes (design 08 §9.2, §9.4; decision "B35 part 2c" (3)): a note
-- with a listed term is refused as a chat line is (returned, so the hit commits), counts with them, and stores no
-- request or invite. Fictitious, made-up terms only; everything rolls back.
-- covers: public.create_ride_request, public.create_invite
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(17);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs a statement as a persona and keeps its effects. A returned answer comes back with the response status the
-- function set; a raised error as {code, message, details}.
create function pg_temp.run(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  perform pg_catalog.set_config('response.status', '', true);
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    v := v || jsonb_build_object('status', nullif(pg_catalog.current_setting('response.status', true), ''));
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
    v := jsonb_build_object('code', v_state, 'message', v_message, 'details', v_detail);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- U-UNR asks a seat on T2 (U-DRV to CSM).
create function pg_temp.ask(p_note text, p_key uuid default null) returns jsonb
language sql as $$
  select pg_temp.run('U-UNR', format(
    'select public.create_ride_request(''a2800000-0000-4000-8000-000000000002'', 33.9708, 35.6176, ''Jounieh highway exit'', '
    'p_note => %L, p_client_request_id => %L)', p_note, p_key))
$$;

-- U-DRV invites the owner of the open pin R1 on T1. The filter runs before the quote is read.
create function pg_temp.invite(p_note text, p_key uuid default null) returns jsonb
language sql as $$
  select pg_temp.run('U-DRV', format(
    'select public.create_invite(''a2800000-0000-4000-8000-000000000001'', ''a3200000-0000-4000-8000-000000000001'', '
    '%L, null, false, %L)', p_note, p_key))
$$;

create function pg_temp.hits(p_code text) returns integer
language sql as $$
  select coalesce(sum(c.hits), 0)::integer from private.rate_limit_counters as c
  where c.action = 'filter_hit@60' and c.subject = pg_temp.uid(p_code)::text
$$;

create function pg_temp.requests(p_kind text) returns integer
language sql as $$
  select count(*)::integer from public.ride_requests as r where r.kind::text = p_kind and r.note like '%zzslur%'
$$;

update public.app_settings set value = '["zzslur"]'::jsonb where key = 'moderation.denylist';

-- 1. A request's note.
create temporary table first_hit as select pg_temp.ask('a zzslur note', 'b3900000-0000-4000-8000-0000000000a1') as r;
select is((select r ->> 'status' from first_hit), '400', 'a listed note answers with HTTP 400');
select is((select (r ->> 'details')::jsonb from first_hit), '{"field": "note", "rule": "community_rules"}'::jsonb,
  'naming the note');
select is(pg_temp.hits('U-UNR'), 1, 'the hit is counted');
select is(pg_temp.requests('request'), 0, 'and no request is stored');
select is(pg_temp.ask('a zzslur note', 'b3900000-0000-4000-8000-0000000000a1') ->> 'status', '400',
  'a resend with the same request id is refused again, not an unfinished call');
select is(pg_temp.hits('U-UNR'), 1, 'and counts once');

-- 2. An invite's note; the second and third hits of its sender file the report.
select is((pg_temp.invite('zzslur') ->> 'details')::jsonb ->> 'field', 'note', 'an invite note is filtered too');
select pg_temp.invite('zzslur two');
select pg_temp.invite('zzslur three');
select is(pg_temp.hits('U-DRV'), 3, 'each counted');
select is((select count(*)::integer from public.reports as r
    where r.reporter_id is null and r.target_user_id = pg_temp.uid('U-DRV') and r.source = 'trip'), 1,
  'the third files a report, from a trip');
select is(pg_temp.requests('invite'), 0, 'no invite is stored');
select is((select count(*)::integer from private.rate_limit_counters as c
    where c.action like 'create\_%' and c.subject in (pg_temp.uid('U-UNR')::text, pg_temp.uid('U-DRV')::text)), 0,
  'a refused note spends none of the daily request or invite caps');

-- 3. An unusual Accept is refused before the filter, as for a chat line.
select pg_catalog.set_config('request.headers', '{"accept": "application/geo+json"}', true);
select is((pg_temp.ask('zzslur') ->> 'details')::jsonb ->> 'field', 'accept', 'a GeoJSON answer is refused');
select pg_catalog.set_config('request.headers', '', true);

-- 4. At the cap a note is refused outright, and a request with no note still goes.
insert into private.rate_limit_counters (action, subject, window_start, hits)
values ('filter_hit@60', pg_temp.uid('U-UNR')::text, date_trunc('minute', now()) - interval '1 minute', 9);
select is(pg_temp.ask('see you there') ->> 'message', 'rate_limited', 'ten hits: no more notes');
select is(pg_temp.invite('zzslur') ->> 'message', 'invalid_input', 'another member''s cap stops nobody else');
select ok(pg_temp.ask(null) ? 'request_id', 'a request with no note goes');

select ok(not has_function_privilege('authenticated', 'private.note_refusal(uuid, text, uuid)', 'execute'),
  'a member cannot call the note filter');
select ok(not has_function_privilege('anon', 'private.note_refusal(uuid, text, uuid)', 'execute'), 'nor may anon');

select * from finish();
rollback;
