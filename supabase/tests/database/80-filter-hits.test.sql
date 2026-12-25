-- B39 (c), the word-filter hit counter (design 08 §9.4; decision "B35 part 2c"): a refused line is answered, not
-- raised, so its count commits; three hits in 24 h file one automatic report; ten refusals in 24 h stop further text.
-- Fictitious, made-up terms only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(35);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Sends as a persona and keeps the effects. A returned answer comes back as it is, with the response status the
-- function set; a raised error as {code, message, details}.
create function pg_temp.send(p_code text, p_body text, p_qr text default null) returns jsonb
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
    v := public.send_message('a3500000-0000-4000-8000-000000000001', p_body, p_qr);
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

create function pg_temp.hits(p_code text) returns integer
language sql as $$
  select coalesce(sum(c.hits), 0)::integer from private.rate_limit_counters as c
  where c.action = 'filter_hit@60' and c.subject = pg_temp.uid(p_code)::text
$$;

create function pg_temp.auto_reports(p_code text) returns integer
language sql as $$
  select count(*)::integer from public.reports as r
  where r.reporter_id is null and r.target_user_id = pg_temp.uid(p_code) and r.evidence -> 'automatic' = 'true'
$$;

update public.app_settings set value = '["zzslur"]'::jsonb where key = 'moderation.denylist';

-- 1. The refusal is an answer with the error's shape and status, and it counts.
create temporary table first_hit as select pg_temp.send('U-ACC', 'zzslur one') as r;
select is((select r ->> 'status' from first_hit), '400', 'a refused line answers with HTTP 400');
select is((select r - 'status' from first_hit),
  jsonb_build_object('code', 'PT400', 'message', 'invalid_input',
    'details', '{"field" : "body", "rule" : "community_rules"}', 'hint', 'errors.invalid_input'),
  'and PostgREST''s error body');
select is(pg_temp.hits('U-ACC'), 1, 'the hit is counted');
select is((select count(*)::integer from public.messages where body like '%zzslur%'), 0, 'and nothing is stored');

-- 2. The third hit in 24 h files one report, by nobody, about the sender.
select pg_temp.send('U-ACC', 'zzslur two');
select is(pg_temp.auto_reports('U-ACC'), 0, 'two hits file nothing');
select pg_temp.send('U-ACC', 'zzslur three');
select is(pg_temp.auto_reports('U-ACC'), 1, 'the third files a report');
select is((select row(r.target_kind, r.category, r.source, r.status, r.note, r.conversation_id, r.evidence -> 'messages')::text
    from public.reports as r where r.reporter_id is null and r.target_user_id = pg_temp.uid('U-ACC')),
  row('member', 'inappropriate_message'::public.report_category, 'chat'::public.report_source,
    'open'::public.report_status, 'Filed automatically: the community rules refused 3 texts in 24 hours.', null::uuid,
    '[]'::jsonb)::text,
  'a member report from the chat, with no text of the refused lines');
select is((select a.actor_kind::text from private.audit_log as a
    join public.reports as r on a.entity_id = r.id::text
    where a.action = 'report.create' and r.reporter_id is null and r.target_user_id = pg_temp.uid('U-ACC')),
  'system', 'the trail names the system');
select pg_temp.send('U-ACC', 'zzslur four');
select is(pg_temp.auto_reports('U-ACC'), 1, 'a fourth hit files no second report');

-- 3. A report closed within the day is not filed again at once.
update public.reports set status = 'dismissed', closed_at = now()
where reporter_id is null and target_user_id = pg_temp.uid('U-ACC');
select pg_temp.send('U-ACC', 'zzslur five');
select is(pg_temp.auto_reports('U-ACC'), 1, 'one automatic report a day at most');

-- 4. The tenth refusal is the last: then no text goes out, listed or not, so the list cannot be probed further.
select pg_temp.send('U-ACC', 'zzslur ' || g) from generate_series(6, 10) as g;
select is(pg_temp.hits('U-ACC'), 10, 'ten hits counted');
select is(pg_temp.send('U-ACC', 'zzslur eleven') ->> 'message', 'rate_limited', 'an eleventh listed line: rate_limited');
select is(pg_temp.send('U-ACC', 'an ordinary line') ->> 'message', 'rate_limited', 'and an ordinary one too');
select is((pg_temp.send('U-ACC', 'an ordinary line') ->> 'details')::jsonb ->> 'retry_after_s',
  (select ceil(extract(epoch from min(c.window_start) + interval '24 hours 1 minute' - now()))::text
   from private.rate_limit_counters as c where c.action = 'filter_hit@60'),
  'retry once the oldest hit leaves the window');
select ok(pg_temp.send('U-ACC', null, 'running_5_late') ? 'message_id', 'a quick reply still goes');
select is(pg_temp.hits('U-ACC'), 10, 'a capped call counts nothing');

select ok((pg_temp.send('U-DRV', 'an ordinary line')) ? 'message_id', 'one member''s cap stops nobody else');

-- 5. Only the last 24 hours count.
update private.rate_limit_counters set window_start = window_start - interval '25 hours' where action = 'filter_hit@60';
select ok(pg_temp.send('U-ACC', 'an ordinary line') ? 'message_id', 'a day later the member writes again');
delete from public.reports where reporter_id is null;
select pg_temp.send('U-ACC', 'zzslur again');
select is(pg_temp.auto_reports('U-ACC'), 0, 'old hits do not add to a new one');

update public.reports set status = 'dismissed', closed_at = now(), created_at = now() - interval '25 hours'
where reporter_id is null and target_user_id = pg_temp.uid('U-ACC');
delete from public.reports where reporter_id is null;

-- 6. A resend of one refused line (same client_msg_id and text, its answer lost) is one hit; other text is another.
delete from private.rate_limit_counters where action = 'filter_hit@60';
create function pg_temp.resend(p_body text) returns text
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as('U-ACC');
  v := public.send_message('a3500000-0000-4000-8000-000000000001', p_body, null,
    'b3900000-0000-4000-8000-000000000001');
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v ->> 'message';
end;
$$;
select pg_temp.resend('zzslur same');
select is(pg_temp.resend('zzslur same'), 'invalid_input', 'a resend is refused again');
select is(pg_temp.hits('U-ACC'), 1, 'and counts once');
select pg_temp.resend('zzslur other');
select is(pg_temp.hits('U-ACC'), 2, 'the same id with other text counts');

-- 7. The marker lives beside the request ids a member chooses: one planted under its key hides no hit (round 2).
insert into private.idempotency_keys (user_id, key, rpc, args_hash, response)
values (pg_temp.uid('U-ACC'),
  md5('filter:b3900000-0000-4000-8000-000000000001:zzslur planted')::uuid, 'block_user', '', '{}');
select pg_temp.resend('zzslur planted');
select is(pg_temp.hits('U-ACC'), 3, 'a planted request id hides no hit');

-- 8. A media type PostgREST cannot write for this function fails after it ran, and would roll the count back
-- (security review): refused before the filter, listed and clean alike.
select pg_catalog.set_config('request.headers', '{"accept": "application/geo+json"}', true);
select is(pg_temp.send('U-ACC', 'zzslur geo') ->> 'details', '{"field" : "accept", "rule" : "not_available"}',
  'a GeoJSON answer is refused for a listed line');
select is(pg_temp.send('U-ACC', 'an ordinary line') ->> 'details', '{"field" : "accept", "rule" : "not_available"}',
  'and for a clean one, so they cannot be told apart');
select pg_catalog.set_config('request.headers', '{"accept": "text/csv, Application/Geo+JSON;q=1"}', true);
select is(pg_temp.send('U-ACC', 'zzslur geo') ->> 'message', 'invalid_input', 'however the header writes it');
select pg_catalog.set_config('request.headers', '{"accept": "application/geo +json"}', true);
select is(pg_temp.send('U-ACC', 'zzslur geo') ->> 'details', '{"field" : "accept", "rule" : "not_available"}',
  'PostgREST ignores spaces inside the type: so does the guard (targeted check)');
select pg_catalog.set_config('request.headers', '{"accept": "application/geo\t+ json"}', true);
select is(pg_temp.send('U-ACC', 'zzslur geo') ->> 'details', '{"field" : "accept", "rule" : "not_available"}',
  'tabs too');
select pg_catalog.set_config('request.headers', '{"accept": "application/vnd.something"}', true);
select is(pg_temp.send('U-ACC', 'zzslur geo') ->> 'details', '{"field" : "accept", "rule" : "not_available"}',
  'any type but the ones a client of this function sends');
select pg_catalog.set_config('request.headers', '{"accept": "Application/JSON; charset=utf-8, text/plain, */*"}', true);
select is(pg_temp.send('U-DRV', 'an ordinary line') ->> 'message', null, 'the usual client headers are taken');
select pg_catalog.set_config('request.headers', '', true);

-- 9. The resend marker is not where a member's own request ids live: a call holding one there could be made to
-- deadlock with the refusal and roll its count back (review of the note filter).
select is((select count(*)::integer from private.idempotency_keys where rpc = 'filter_refusal'), 0,
  'a refusal writes no idempotency row');

-- 10. The marker names the member, so it goes with the account, as the other counters do (08 retention table): account
-- deletion removes a counter whose subject is the member's id or ends with ':' and that id.
create temporary table gone as select pg_temp.uid('U-ACC')::text as id;
select ok((select count(*) from private.rate_limit_counters as c, gone
    where c.action = 'filter_seen@86400' and position(gone.id in c.subject) > 0) > 0,
  'before the deletion, a resend marker holds the member''s id');
set local session_replication_role = replica;
update public.reports set status = 'dismissed', closed_at = now() where target_user_id = pg_temp.uid('U-ACC');
update public.profile_private set deletion_requested_at = now() - interval '5 days' where user_id = pg_temp.uid('U-ACC');
set local session_replication_role = origin;
select is(svc.delete_account((select id::uuid from gone), now() + interval '11 days') ->> 'user_id', (select id from gone),
  'the member is deleted');
select is((select count(*)::integer from private.rate_limit_counters as c, gone where position(gone.id in c.subject) > 0), 0,
  'and no counter, the resend marker included, still holds their id');

select ok(not has_function_privilege('authenticated', 'private.filter_refusal(uuid, text, text, uuid, text)', 'execute'),
  'a member cannot call the counter');

select * from finish();
rollback;
