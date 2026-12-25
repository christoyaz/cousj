-- B39 (c), the word filter on request and invite notes (design 08 §9.2, §9.4; decision "B35 part 2c" (3)): a note
-- with a listed term is refused as a chat line is (returned, so the hit commits), counts with them, and stores no
-- request or invite. Fictitious, made-up terms only; everything rolls back.
-- covers: public.create_ride_request, public.create_invite
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(30);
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

-- 5. Where the filter runs. After the ownership, block, pin and visibility checks: a listed and a clean note fail
-- them alike, and nothing is counted.
create function pg_temp.ask_on(p_code text, p_trip uuid, p_note text) returns jsonb
language sql as $$
  select pg_temp.run(p_code, format(
    'select public.create_ride_request(%L, 33.9708, 35.6176, ''Jounieh highway exit'', p_note => %L)', p_trip, p_note))
$$;

create function pg_temp.invite_as(p_code text, p_pin uuid, p_note text, p_key uuid default null) returns jsonb
language sql as $$
  select pg_temp.run(p_code, format(
    'select public.create_invite(''a2800000-0000-4000-8000-000000000001'', %L, %L, null, false, %L)',
    p_pin, p_note, p_key))
$$;

create temporary table before_checks as
select pg_temp.hits('U-DRV') as drv, pg_temp.hits('U-BLK') as blk, pg_temp.hits('U-PIN') as pin,
  pg_temp.hits('U-ACC') as acc;
-- A second driver, so that T1 is someone else's trip to them.
insert into public.attestations (user_id, kind, text_version, valid_until)
values (pg_temp.uid('U-ACC'), 'driver_licence_insurance', 'driver_licence_insurance@v1', now() + interval '12 months');

create temporary table checks as
select c.name, pg_temp.ask_on(c.code, c.trip::uuid, 'zzslur') as listed,
  pg_temp.ask_on(c.code, c.trip::uuid, 'see you there') as clean
from (values ('own', 'U-DRV', 'a2800000-0000-4000-8000-000000000002'),
             ('unseen', 'U-PIN', 'a2800000-0000-4000-8000-0000000000ff'),
             ('blocked', 'U-BLK', 'a2800000-0000-4000-8000-000000000002')) as c (name, code, trip);
insert into checks
select c.name, pg_temp.invite_as(c.code, c.pin::uuid, 'zzslur'), pg_temp.invite_as(c.code, c.pin::uuid, 'see you there')
from (values ('not_my_trip', 'U-ACC', 'a3200000-0000-4000-8000-000000000001'),
             ('no_pin', 'U-DRV', 'a3200000-0000-4000-8000-0000000000ff'),
             ('blocked_pin', 'U-DRV', 'a3200000-0000-4000-8000-000000000003')) as c (name, code, pin);

select is((select listed from checks where name = 'own'), (select clean from checks where name = 'own'),
  'a listed note on the caller''s own trip fails as a clean one');
select is((select (listed ->> 'details')::jsonb ->> 'rule' from checks where name = 'own'), 'own_trip', 'as their own trip');
select is((select listed from checks where name = 'unseen'), (select clean from checks where name = 'unseen'),
  'and so on a trip the caller cannot see');
select is((select listed from checks where name = 'blocked'), (select clean from checks where name = 'blocked'),
  'and so on a blocked driver''s trip');
select is((select array_agg(listed ->> 'message' order by name) from checks where name in ('unseen', 'blocked')),
  array['not_found', 'not_found'], 'both not_found');
select is((select listed from checks where name = 'not_my_trip'), (select clean from checks where name = 'not_my_trip'),
  'a listed invite note on someone else''s trip fails as a clean one');
select is((select listed from checks where name = 'no_pin'), (select clean from checks where name = 'no_pin'),
  'and so for a pin that is not there');
select is((select listed from checks where name = 'blocked_pin'), (select clean from checks where name = 'blocked_pin'),
  'and so for a blocked member''s pin');
select is((select array_agg(listed ->> 'message' order by name) from checks
    where name in ('not_my_trip', 'no_pin', 'blocked_pin')),
  array['not_found', 'not_found', 'not_found'], 'all not_found');
select is(row(pg_temp.hits('U-DRV'), pg_temp.hits('U-BLK'), pg_temp.hits('U-PIN'), pg_temp.hits('U-ACC'))::text,
  (select row(b.drv, b.blk, b.pin, b.acc)::text from before_checks as b), 'none of them counts a hit');

-- An invite resent with the same request id is refused again and counts once.
create temporary table resent as
select n, pg_temp.invite_as('U-DRV', 'a3200000-0000-4000-8000-000000000001', 'zzslur again',
  'b3900000-0000-4000-8000-0000000000b1') ->> 'status' as status
from generate_series(1, 2) as n;
select is((select array_agg(status order by n) from resent), array['400', '400'], 'a resent invite answers 400 both times');
select is(pg_temp.hits('U-DRV'), (select drv + 1 from before_checks), 'and counts once');

-- Before the caps: at the pending cap a listed note still answers community_rules.
update public.app_settings set value = '1' where key = 'request.max_pending_per_passenger';
select pg_temp.ask_on('U-PIN', 'a2800000-0000-4000-8000-000000000002', 'see you there');
select is(array[pg_temp.ask_on('U-PIN', 'a2800000-0000-4000-8000-000000000001', 'see you there') ->> 'message',
    (pg_temp.ask_on('U-PIN', 'a2800000-0000-4000-8000-000000000001', 'zzslur') ->> 'details')::jsonb ->> 'rule'],
  array['rate_limited', 'community_rules'], 'at the pending cap, a listed note is still refused as one');

select ok(not has_function_privilege('authenticated', 'private.note_refusal(uuid, text, uuid)', 'execute'),
  'a member cannot call the note filter');
select ok(not has_function_privilege('anon', 'private.note_refusal(uuid, text, uuid)', 'execute'), 'nor may anon');

select * from finish();
rollback;
