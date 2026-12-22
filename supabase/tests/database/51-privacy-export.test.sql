-- B43 part 1 (03 §4.10; 05 M60; 08 §20.10; 02 §6.1.10; 01 §11): the data export's request side. The member
-- asks (request_data_export) and reads the state (get_data_export); export-my-data, with the service key, builds
-- the file (svc.export_account, part 2) and closes it with svc.export_mark_ready or svc.export_mark_failed. Who may
-- execute them is the generated matrix (supabase/tests/rpc/); this file proves the behaviour and the `rules` rows
-- of security/rpc-matrix.yaml. Fictitious people only (the
-- personas of 08 §7.1); everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(58);
set local search_path = "$user", public, extensions;

-- A persona's account id.
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona (or svc): its result as jsonb, or {state, message, detail, hint} when it
-- raises. The caller is the owner again afterwards.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
  v_hint text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail,
      v_hint = pg_exception_hint;
    v := jsonb_build_object('state', v_state, 'message', v_message,
      'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end,
      'hint', nullif(v_hint, ''));
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.request(p_code text) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, 'select public.request_data_export()')
$$;
create function pg_temp.state(p_code text) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, 'select public.get_data_export()')
$$;
create function pg_temp.svc(p_sql text) returns jsonb
language sql as $$
  select pg_temp.run_as('svc', p_sql)
$$;
create function pg_temp.keys(p jsonb) returns text[]
language sql immutable as $$
  select array_agg(k order by k) from jsonb_object_keys(p) as k
$$;
create function pg_temp.export_id(p jsonb) returns uuid
language sql immutable as $$
  select (p ->> 'export_id')::uuid
$$;

-- The bucket (01 §11): private, 20 MB, zip files only; and no client policy on storage.objects (02 §7.3).
select is(
  (select jsonb_build_object('public', b.public, 'size', b.file_size_limit, 'mime', b.allowed_mime_types)
   from storage.buckets as b where b.id = 'exports'),
  '{"public": false, "size": 20971520, "mime": ["application/zip"]}'::jsonb,
  'the exports bucket is private, holds at most 20 MB, zip files only');
select is(
  (select count(*)::int from pg_policies as p
   where p.schemaname = 'storage' and p.tablename = 'objects'
     and p.roles && array['public', 'anon', 'authenticated']::name[]),
  0, 'no member or anonymous policy on storage.objects: a member reads an export only through its signed URL');

-- No export yet: nothing to show, and one may be asked now.
select is(pg_temp.state('U-UNR'), '{"export": null, "next_allowed_at": null}'::jsonb,
  'a member with no export: none, and nothing to wait for');

-- The request (03 §4.10): a row, the audit entry, the state as M60 shows it.
select pg_temp.request('U-UNR') as v \gset first_
select is(pg_temp.keys(:'first_v'::jsonb), array['export_id', 'next_allowed_at', 'requested_at', 'status'],
  'request_data_export returns the export id, its state, when it was asked and when the next may be');
select is(:'first_v'::jsonb ->> 'status', 'preparing', 'a new export is preparing');
select is(
  (select jsonb_build_object('user', e.user_id = pg_temp.uid('U-UNR'), 'status', e.status, 'path', e.object_path,
     'gap_s', extract(epoch from e.next_allowed_at - e.requested_at)::int)
   from public.data_exports as e where e.id = pg_temp.export_id(:'first_v'::jsonb)),
  jsonb_build_object('user', true, 'status', 'requested', 'path', null, 'gap_s', 86400),
  'the row is the caller''s, requested, with no file yet, and the next allowed 24 hours later');
select is((:'first_v'::jsonb ->> 'next_allowed_at')::timestamptz,
  (select e.next_allowed_at from public.data_exports as e where e.id = pg_temp.export_id(:'first_v'::jsonb)),
  'the answer says when the next export may be asked');
select is(
  (select jsonb_build_object('actor', a.actor_id = pg_temp.uid('U-UNR'), 'kind', a.actor_kind, 'diff', a.diff)
   from private.audit_log as a
   where a.action = 'export.requested' and a.entity = 'data_export'
     and a.entity_id = :'first_v'::jsonb ->> 'export_id'),
  '{"actor": true, "kind": "member", "diff": {}}'::jsonb,
  'the request is audited, export.requested by the member (08 §20.10)');

-- rule a_second_request_within_24_hours: rate_limited, with how long to wait.
select is(pg_temp.request('U-UNR') - 'detail',
  '{"state": "PT429", "message": "rate_limited", "hint": "errors.rate_limited"}'::jsonb,
  'a second export within 24 hours is rate_limited');
select is(pg_temp.request('U-UNR') -> 'detail' -> 'limit', '1'::jsonb, 'with the limit, one a day');
select ok((pg_temp.request('U-UNR') -> 'detail' ->> 'retry_after_s')::int between 86000 and 86400,
  'and the seconds until the next one may be asked');

-- The state while it is built.
select is(pg_temp.state('U-UNR') -> 'export',
  jsonb_build_object('export_id', :'first_v'::jsonb ->> 'export_id', 'status', 'preparing',
    'requested_at', :'first_v'::jsonb -> 'requested_at', 'ready_at', null, 'expires_at', null),
  'get_data_export shows the latest export, preparing');
select is(pg_temp.state('U-UNR') -> 'next_allowed_at', :'first_v'::jsonb -> 'next_allowed_at',
  'and when the next may be asked');
select is(
  pg_temp.run_as('U-UNR', format('select public.get_data_export(%L)', :'first_v'::jsonb ->> 'export_id')) -> 'export' ->> 'status',
  'preparing', 'the same export when named');

-- rule another_members_export: not_found, as an id that does not exist.
select is(
  pg_temp.run_as('U-REQ', format('select public.get_data_export(%L)', :'first_v'::jsonb ->> 'export_id')) ->> 'message',
  'not_found', 'another member''s export is not_found');
select is(pg_temp.run_as('U-REQ', $$select public.get_data_export(gen_random_uuid())$$) ->> 'message',
  'not_found', 'like an export that does not exist');

-- The build (svc.export_account, part 2) takes the export from requested to building; here the owner does it.
update public.data_exports set status = 'building' where id = pg_temp.export_id(:'first_v'::jsonb);
select is(pg_temp.state('U-UNR') -> 'export' ->> 'status', 'preparing', 'a building export is still preparing to the member');

-- The ready file (01 §11): only the member's own path, then the notification (03 §4.10: export.ready in-app).
select is(
  pg_temp.svc(format('select svc.export_mark_ready(%L, %L)', :'first_v'::jsonb ->> 'export_id',
    pg_temp.uid('U-REQ')::text || '/' || (:'first_v'::jsonb ->> 'export_id') || '.zip')) ->> 'message',
  'invalid_input', 'a path under another member''s folder is refused');
select is(
  pg_temp.svc(format('select svc.export_mark_ready(%L, %L)', :'first_v'::jsonb ->> 'export_id',
    pg_temp.uid('U-UNR')::text || '/other.zip')) -> 'detail',
  '{"field": "object_path", "rule": "export_path"}'::jsonb,
  'and so is any path but <member>/<export>.zip');
select pg_temp.svc(format('select svc.export_mark_ready(%L, %L)', :'first_v'::jsonb ->> 'export_id',
  pg_temp.uid('U-UNR')::text || '/' || (:'first_v'::jsonb ->> 'export_id') || '.zip')) as v \gset ready_
select is(pg_temp.keys(:'ready_v'::jsonb), array['expires_at', 'export_id', 'object_path', 'user_id'],
  'svc.export_mark_ready returns the file''s path, its member and when it expires');
select is(
  (select jsonb_build_object('status', e.status, 'life_s', extract(epoch from e.expires_at - e.ready_at)::int,
     'path', e.object_path)
   from public.data_exports as e where e.id = pg_temp.export_id(:'first_v'::jsonb)),
  jsonb_build_object('status', 'ready', 'life_s', 86400,
    'path', pg_temp.uid('U-UNR')::text || '/' || (:'first_v'::jsonb ->> 'export_id') || '.zip'),
  'the export is ready for 24 hours');
select is(
  (select jsonb_build_object('type', n.type, 'ctx', n.ctx) from public.notifications as n
   where n.user_id = pg_temp.uid('U-UNR') and n.type = 'export.ready'),
  jsonb_build_object('type', 'export.ready', 'ctx', jsonb_build_object('export_id', :'first_v'::jsonb ->> 'export_id')),
  'the member is told the file is ready (export.ready)');
select is(pg_temp.state('U-UNR') -> 'export' ->> 'status', 'ready', 'the member sees it ready');
select is((pg_temp.state('U-UNR') -> 'export' ->> 'expires_at')::timestamptz,
  (:'ready_v'::jsonb ->> 'expires_at')::timestamptz, 'with when it expires');
-- rule not_building: invalid_state.
select is(
  pg_temp.svc(format('select svc.export_mark_ready(%L, %L)', :'first_v'::jsonb ->> 'export_id',
    :'ready_v'::jsonb ->> 'object_path')) ->> 'message',
  'invalid_state', 'a ready export is not marked ready again');
-- rule ready_expired_or_failed: invalid_state.
select is(
  pg_temp.svc(format('select svc.export_mark_failed(%L, %L)', :'first_v'::jsonb ->> 'export_id', 'build_failed')) ->> 'message',
  'invalid_state', 'nor marked failed');

-- Past its 24 hours the file is expired, even before the retention job deletes it.
update public.data_exports set ready_at = now() - interval '25 hours', expires_at = now() - interval '1 hour'
where id = pg_temp.export_id(:'first_v'::jsonb);
select is(pg_temp.state('U-UNR') -> 'export' ->> 'status', 'expired', 'past expires_at the export shows expired');

-- A failed export does not count against the day (rule a_fourth_request_the_same_day_after_failures caps the retries).
select pg_temp.request('U-INV') as v \gset fail1_
select is(
  pg_temp.svc(format('select svc.export_mark_failed(%L, %L)', :'fail1_v'::jsonb ->> 'export_id', 'Build Failed!')) -> 'detail',
  '{"field": "error_code", "rule": "code"}'::jsonb, 'an error that is not a code is refused');
select is(
  pg_temp.svc(format('select svc.export_mark_failed(%L, %L)', :'fail1_v'::jsonb ->> 'export_id', 'build_failed')),
  jsonb_build_object('export_id', :'fail1_v'::jsonb ->> 'export_id', 'status', 'failed'),
  'svc.export_mark_failed closes the export as failed');
select is(pg_temp.state('U-INV') -> 'export' ->> 'status', 'failed', 'the member sees it failed');
select is(pg_temp.state('U-INV') -> 'next_allowed_at', 'null'::jsonb, 'and may ask again at once');
select pg_temp.request('U-INV') as v \gset fail2_
select is(:'fail2_v'::jsonb ->> 'status', 'preparing', 'a failed export does not count: a second one is asked');
select is(pg_temp.svc(format('select svc.export_mark_failed(%L, %L)', :'fail2_v'::jsonb ->> 'export_id', 'too_large')) ->> 'status',
  'failed', 'set-up: the second fails too');
select pg_temp.request('U-INV') as v \gset fail3_
select is(:'fail3_v'::jsonb ->> 'status', 'preparing', 'a third after a second failure');
select is(pg_temp.svc(format('select svc.export_mark_failed(%L, %L)', :'fail3_v'::jsonb ->> 'export_id', 'too_large')) ->> 'status',
  'failed', 'set-up: and the third');
select is(pg_temp.request('U-INV') - 'hint',
  '{"state": "PT429", "message": "rate_limited", "detail": {"limit": 3, "retry_after_s": null}}'::jsonb
    || jsonb_build_object('detail', jsonb_build_object('limit', 3, 'retry_after_s',
      pg_temp.request('U-INV') -> 'detail' -> 'retry_after_s')),
  'but the attempts of a day are capped at the limit plus two, three, even when all failed');

-- An export left unfinished past the build time (15 minutes) is failed: the member is not kept waiting a day.
insert into public.data_exports (user_id, status, requested_at, next_allowed_at)
values (pg_temp.uid('U-BLK'), 'building', now() - interval '20 minutes', now() + interval '23 hours 40 minutes');
select is(pg_temp.state('U-BLK') -> 'export' ->> 'status', 'failed', 'an export building for 20 minutes shows failed');
select is(pg_temp.state('U-BLK') -> 'next_allowed_at', 'null'::jsonb, 'and does not hold back the next one');
select is(pg_temp.request('U-BLK') ->> 'status', 'preparing', 'which the member may ask at once');
select is(
  (select e.error_code from public.data_exports as e
   where e.user_id = pg_temp.uid('U-BLK') and e.requested_at < now() - interval '15 minutes'),
  'timeout', 'the stale one is closed as failed, timeout');

-- The state machine (02 §9): every edge between the five states, and the trigger that enforces them.
create function pg_temp.edge_ok(p_from text, p_to text) returns boolean
language plpgsql as $$
begin
  perform private.check_transition('data_exports', p_from, p_to);
  return true;
exception when sqlstate 'PT409' then
  return false;
end;
$$;
select is(
  (select array_agg(f || '>' || t order by f, t)
   from unnest(array['requested', 'building', 'ready', 'expired', 'failed']) as f,
     unnest(array['requested', 'building', 'ready', 'expired', 'failed']) as t
   where f <> t and pg_temp.edge_ok(f, t)),
  array['building>failed', 'building>ready', 'ready>expired', 'requested>building', 'requested>failed'],
  'the export has exactly five edges: requested to building or failed, building to ready or failed, ready to expired');
select throws_ok(
  $$update public.data_exports set status = 'ready', object_path = user_id::text || '/' || id::text || '.zip',
      ready_at = now(), expires_at = now() + interval '1 day'
    where id = 'e4300000-0000-4000-8000-000000000002'$$,
  'PT409', 'invalid_state', 'the trigger refuses an export that goes from requested to ready without being built');
select throws_ok(
  $$update public.data_exports set status = 'ready' where id = 'e4300000-0000-4000-8000-000000000001'$$,
  'PT409', 'invalid_state', 'and one that comes back from expired');

-- rule not_building: invalid_state, for every state but building, and for a build past its window.
select is(pg_temp.svc(format('select svc.export_mark_ready(%L, %L)', 'e4300000-0000-4000-8000-000000000002',
    pg_temp.uid('U-PAST')::text || '/e4300000-0000-4000-8000-000000000002.zip')) -> 'detail',
  '{"state": "requested", "allowed": ["building"]}'::jsonb, 'an export not yet built is not marked ready');
update public.data_exports set requested_at = now() - interval '2 days' where id = 'e4300000-0000-4000-8000-000000000003';
select is(pg_temp.svc(format('select svc.export_mark_ready(%L, %L)', 'e4300000-0000-4000-8000-000000000003',
    pg_temp.uid('U-PAST')::text || '/e4300000-0000-4000-8000-000000000003.zip')) -> 'detail',
  '{"state": "failed", "allowed": ["building"]}'::jsonb, 'nor one whose build ran past its window: it is failed');
-- rule unknown_export: not_found.
select is(pg_temp.svc($$select svc.export_mark_ready(gen_random_uuid(), 'x/y.zip')$$) ->> 'message', 'not_found',
  'marking an export nobody asked for ready is not_found');
select is(pg_temp.svc($$select svc.export_mark_failed(gen_random_uuid(), 'build_failed')$$) ->> 'message', 'not_found',
  'and marking it failed');
-- rule ready_expired_or_failed: invalid_state, and a failed export keeps its first error.
select is(pg_temp.svc(format('select svc.export_mark_failed(%L, %L)', :'fail1_v'::jsonb ->> 'export_id', 'other_code')) ->> 'message',
  'invalid_state', 'a failed export is not marked failed again');
select is((select e.error_code from public.data_exports as e where e.id = pg_temp.export_id(:'fail1_v'::jsonb)),
  'build_failed', 'and keeps its first error code');

-- The build window is 15 minutes, and a stale export of another member is left alone.
select is(pg_temp.state('U-BLK') -> 'export' ->> 'status', 'preparing', 'set-up: U-BLK''s new export is preparing');
select is((select e.status::text from public.data_exports as e where e.id = 'e4300000-0000-4000-8000-000000000002'),
  'requested', 'another member''s stale export is not touched by this member''s request');
insert into public.data_exports (id, user_id, status, requested_at, next_allowed_at)
values ('e4300000-0000-4000-8000-0000000000a1', pg_temp.uid('U-PIN'), 'building', now() - interval '14 minutes',
  now() + interval '23 hours 46 minutes');
select is(pg_temp.state('U-PIN') -> 'export' ->> 'status', 'preparing', 'a build of 14 minutes is still preparing');
update public.data_exports set requested_at = now() - interval '16 minutes'
where id = 'e4300000-0000-4000-8000-0000000000a1';
select is(pg_temp.state('U-PIN') -> 'export' ->> 'status', 'failed', 'one of 16 minutes shows failed');
update public.data_exports set requested_at = now() - interval '14 minutes'
where id = 'e4300000-0000-4000-8000-0000000000a1';

-- The limit is the setting limits.exports_per_day: with two a day, a second export is allowed and a third is not.
select is(pg_temp.request('U-PIN') ->> 'message', 'rate_limited', 'with the limit at one, a live export blocks a new one');
update public.app_settings set value = '2' where key = 'limits.exports_per_day';
select is(pg_temp.request('U-PIN') ->> 'status', 'preparing', 'with the limit at two, a second export is asked');
select is(pg_temp.request('U-PIN') -> 'detail' -> 'limit', '2'::jsonb, 'and a third is refused with the limit of two');

-- rule account_deleting: account_inactive, for the member's calls (svc.export_account, part 2, will refuse it too).
select pg_temp.request('U-CXL') as v \gset cxl_
update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid('U-CXL');
select is(pg_temp.request('U-CXL') ->> 'message', 'account_inactive', 'a deleting account asks no export');
select is(pg_temp.state('U-CXL') ->> 'message', 'account_inactive', 'nor reads one');

select * from finish();
rollback;
