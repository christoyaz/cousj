-- B13a (design 02 §6.6; 03 §1.7, §3.20, §4.1, §4.13, §6, T-OUT-1, T-OUT-3, T-OUT-4; 01 §10.1; 08 §6.3, §14):
-- the inbox, the outbox and the push tokens, private.emit complete, register_push_token and
-- unregister_push_token, the svc functions notify-dispatch and push-receipts call, the pg_net wake and the two
-- jobs. Who may execute what is the generated matrix (supabase/tests/rpc/); this file proves the behaviour and
-- the `rules` rows of security/rpc-matrix.yaml. The Edge Functions and the fake Expo Push server are B13b.
-- Fictitious people only (the personas of 08 §7.1); every Vault secret here is a fictitious test value, and
-- everything rolls back, the pg_net queue included (pg_net sends only after a commit).
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(127);
set local search_path = "$user", public, extensions;

-- What a statement raises, as {state, message, detail (parsed), hint}; {"state": "none"} when it raises nothing.
create function pg_temp.error_of(p_sql text) returns jsonb
language plpgsql
as $$
declare
  v_state text;
  v_message text;
  v_detail text;
  v_hint text;
begin
  execute p_sql;
  return '{"state": "none"}';
exception when others then
  get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail,
    v_hint = pg_exception_hint;
  return jsonb_build_object('state', v_state, 'message', v_message,
    'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end,
    'hint', nullif(v_hint, ''));
end;
$$;

-- invalid_input with its field and rule (03 §1.3).
create function pg_temp.invalid(p_field text, p_rule text) returns jsonb
language sql immutable as $$
  select jsonb_build_object('state', 'PT400', 'message', 'invalid_input',
    'detail', jsonb_build_object('field', p_field, 'rule', p_rule), 'hint', 'errors.invalid_input')
$$;

-- A persona's account id.
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona and keeps its effects: its result as jsonb, or {state, message} when it
-- raises (the raise rolls its own effects back). The caller is the owner again afterwards.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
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

-- private.emit with an actor: auth.uid() reads the claims PostgREST sets, so the owner sets them around it.
create function pg_temp.emit_by(p_actor text, p_event text, p_to text, p_key text) returns void
language plpgsql
as $$
begin
  perform pg_catalog.set_config('request.jwt.claims',
    case when p_actor is null then '' else json_build_object('sub', pg_temp.uid(p_actor))::text end, true);
  perform private.emit(p_event, pg_temp.uid(p_to), '{}', p_key);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
end;
$$;

create function pg_temp.inbox(p_key text) returns bigint
language sql stable as $$ select count(*) from public.notifications as n where n.dedupe_key = p_key $$;
create function pg_temp.outbox(p_key text) returns private.notification_outbox
language sql stable as $$ select o.* from private.notification_outbox as o where o.dedupe_key = p_key $$;
create function pg_temp.queued(p_name text) returns bigint
language sql stable as $$
  select count(*) from net.http_request_queue as q where q.url like '%/' || p_name
$$;

-- ---------------------------------------------------------------------------------------------------------
-- The platform: pg_net in extensions, pg_cron in its own schema (02 §1.1), and the two jobs of 03 §6.
select is((select n.nspname::text from pg_catalog.pg_extension as e join pg_catalog.pg_namespace as n
    on n.oid = e.extnamespace where e.extname = 'pg_net'), 'extensions', 'pg_net is installed in extensions (02 §1.1)');
select ok(exists (select 1 from pg_catalog.pg_extension as e where e.extname = 'pg_cron'), 'pg_cron is installed');
select is((select j.schedule || ' ' || j.command from cron.job as j where j.jobname = 'outbox-sweep'),
  '* * * * * select private.job_outbox_sweep(now())', 'outbox-sweep runs every minute (03 §6, PLAN F5)');
select is((select j.schedule || ' ' || j.command from cron.job as j where j.jobname = 'push-receipts'),
  '11-59/15 * * * * select private.job_push_receipts(now())', 'push-receipts runs every 15 minutes at :11 (03 §6)');
select is((select (s.value #>> '{}')::int from public.app_settings as s where s.key = 'limits.push_tokens_per_day'),
  10, 'limits.push_tokens_per_day is 10 (08 §14)');

-- The tables of 02 §6.6, with the B13a amendment: an inbox row's id is a uuid (02 §1.1 entity ids; the
-- notification.created payload of 02 §7.2, B12).
select col_type_is('public', 'notifications', 'id', 'uuid', 'notifications.id is a uuid');
select col_type_is('private', 'notification_outbox', 'notification_id', 'uuid', 'the outbox points at it by uuid');
select col_default_is('private', 'notification_outbox', 'status', 'pending'::public.outbox_status,
  'an outbox row starts pending (03 §3.20)');
select col_default_is('public', 'push_tokens', 'provider', 'expo'::public.push_provider, 'a token is an Expo token by default');
select ok(exists (select 1 from pg_catalog.pg_indexes as i where i.schemaname = 'private'
    and i.tablename = 'notification_outbox' and i.indexdef like '%(status, next_attempt_at)%'
    and i.indexdef like '%WHERE%pending%failed%'), 'the outbox has the due-row index of 02 §6.6.2');
select ok(exists (select 1 from pg_catalog.pg_indexes as i where i.schemaname = 'public'
    and i.tablename = 'notifications' and i.indexdef like '%(user_id)%WHERE (read_at IS NULL)%'),
  'the inbox has the unread-badge index of 02 §6.6.1');
select is(pg_temp.error_of($$insert into public.notifications (user_id, type) values ('5b000000-0000-4000-8000-000000000002', 'NoDots')$$) ->> 'state',
  '23514', 'a notification type is a dotted lower-case code');
select is(pg_temp.error_of($$insert into public.notifications (user_id, type, deep_link) values ('5b000000-0000-4000-8000-000000000002', 'request.created', 'https://x.test/a')$$) ->> 'state',
  '23514', 'a deep link uses the app''s own scheme (01 §7.3)');
select is(pg_temp.error_of($$insert into public.notifications (user_id, type, ctx) values ('5b000000-0000-4000-8000-000000000002', 'request.created', '{"a": {"b": 1}}')$$) ->> 'state',
  '23514', 'ctx is one flat object (private.params_ok)');
select is(pg_temp.error_of($$update private.notification_outbox set last_error = repeat('x', 501)$$) ->> 'state',
  '23514', 'last_error is at most 500 characters');
select is(pg_temp.error_of($$update private.notification_outbox set generic_key = 'Your trip to Mar Roukoz'$$) ->> 'state',
  '23514', 'generic_key is a push.* key, never a text');
select is(pg_temp.error_of($$update public.push_tokens set app_version = '1.0'$$) ->> 'state',
  '23514', 'app_version is x.y.z');

-- ---------------------------------------------------------------------------------------------------------
-- private.emit (03 §1.7): the inbox row always (with its broadcast), the outbox row only for a push event of a
-- recipient with a token, one row per dedupe_key, never to the actor, never to a member who blocked the actor.
select is(pg_temp.error_of($$select private.emit('no.such_event', '5b000000-0000-4000-8000-000000000002', '{}', 'x1')$$),
  pg_temp.invalid('event_type', 'catalogue'), 'an event outside the catalogue of 03 §3.20 is refused');
select is(pg_temp.error_of($$select private.emit('request.created', null, '{}', 'x2')$$),
  pg_temp.invalid('recipient_id', 'required'), 'a recipient is required');
select is(pg_temp.error_of($$select private.emit('request.created', '5b000000-0000-4000-8000-000000000002', '{"lat": 33.9}', 'x3')$$),
  pg_temp.invalid('ctx', 'coordinate'), 'ctx never holds a coordinate (03 §1.7)');
select is(pg_temp.error_of($$select private.emit('request.created', '5b000000-0000-4000-8000-000000000002', '{"a": [1]}', 'x4')$$),
  pg_temp.invalid('ctx', 'params'), 'ctx is flat ids, names, times and amounts (private.params_ok)');

select pg_temp.emit_by(null, 'request.created', 'U-ACC', 'b13:acc:1');
select is(pg_temp.inbox('b13:acc:1'), 1::bigint, 'emit writes the inbox row');
select is((select m.payload ->> 'notification_id' from realtime.messages as m
    where m.topic = 'user:' || pg_temp.uid('U-ACC') and m.event = 'notification.created'),
  (select n.id::text from public.notifications as n where n.dedupe_key = 'b13:acc:1'),
  'and broadcasts notification.created with its id on the recipient''s user: topic (B12)');
select ok((pg_temp.outbox('b13:acc:1')).id is null, 'no outbox row for a recipient without a push token');

insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-ACC'), 'ExponentPushToken[b13-acc]', 'android', '1.0.0');
select pg_temp.emit_by(null, 'request.created', 'U-ACC', 'b13:acc:2');
select is(
  (select jsonb_build_object('generic_key', o.generic_key, 'priority', o.priority, 'status', o.status,
     'recipient', o.recipient_id, 'event', o.event_type, 'attempts', o.attempts)
   from private.notification_outbox as o where o.dedupe_key = 'b13:acc:2'),
  jsonb_build_object('generic_key', 'push.request', 'priority', 'high', 'status', 'pending',
    'recipient', pg_temp.uid('U-ACC'), 'event', 'request.created', 'attempts', 0),
  'a push event to a member with a token writes a pending outbox row with the generic key (03 §3.20)');
select is((pg_temp.outbox('b13:acc:2')).notification_id,
  (select n.id from public.notifications as n where n.dedupe_key = 'b13:acc:2'), 'the outbox row points at its inbox row');
select pg_temp.emit_by(null, 'request.created', 'U-ACC', 'b13:acc:2');
select is(pg_temp.inbox('b13:acc:2'), 1::bigint, 'the same dedupe_key again writes no second inbox row (T-OUT-3)');
select is((select count(*) from private.notification_outbox as o where o.dedupe_key = 'b13:acc:2'), 1::bigint,
  'and no second outbox row (T-OUT-3; 03 RC-22)');
select pg_temp.emit_by(null, 'request.withdrawn', 'U-ACC', 'b13:acc:3');
select is(array[pg_temp.inbox('b13:acc:3'), coalesce((pg_temp.outbox('b13:acc:3')).id, 0)], array[1, 0]::bigint[],
  'an in-app event (I) lands in the inbox and never pushes');
select pg_temp.emit_by(null, 'request.created', 'U-ACC', null);
select is((select count(*) from private.notification_outbox as o where o.dedupe_key like 'notification:%'), 1::bigint,
  'an event without a dedupe key still gets one outbox row, keyed by its inbox row');

select pg_temp.emit_by('U-ACC', 'request.created', 'U-ACC', 'b13:self');
select is(pg_temp.inbox('b13:self'), 0::bigint, 'never to the actor about their own action (03 §1.7)');
select pg_temp.emit_by('U-BLK', 'request.created', 'U-DRV', 'b13:blocked');
select is(pg_temp.inbox('b13:blocked'), 0::bigint, 'never to a member who blocked the actor (U-DRV blocked U-BLK)');
select pg_temp.emit_by('U-DRV', 'request.created', 'U-BLK', 'b13:blocker');
select is(pg_temp.inbox('b13:blocker'), 1::bigint, 'the rule is one way: U-BLK did not block U-DRV');

-- Quiet hours (03 §3.20, notify.quiet_hours 22:00-07:00 Beirut): only a low event waits for 07:00.
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-REQ'), 'ExponentPushToken[b13-req]', 'ios', '1.0.0');
-- Fixed instants in January 2030 (EET, UTC+2), so these rows are never due while this file runs.
select private.emit('rating.requested', pg_temp.uid('U-REQ'), '{}', 'b13:quiet:low', '2030-01-10 21:30:00+00');
select private.emit('request.created', pg_temp.uid('U-REQ'), '{}', 'b13:quiet:high', '2030-01-10 21:30:00+00');
select private.emit('rating.requested', pg_temp.uid('U-REQ'), '{}', 'b13:day:low', '2030-01-10 12:00:00+00');
select is((pg_temp.outbox('b13:quiet:low')).not_before, '2030-01-11 05:00:00+00'::timestamptz,
  'a low event at 23:30 Beirut waits for 07:00 Beirut');
select is((pg_temp.outbox('b13:quiet:low')).next_attempt_at, '2030-01-11 05:00:00+00'::timestamptz,
  'and is not tried before then');
select is((pg_temp.outbox('b13:quiet:high')).not_before, '2030-01-10 21:30:00+00'::timestamptz,
  'a high event goes out at once, even at night');
select is((pg_temp.outbox('b13:day:low')).not_before, '2030-01-10 12:00:00+00'::timestamptz,
  'a low event in the day goes out at once');
-- Two rows of U-REQ due now (high and normal, so the hour of the run does not matter).
select private.emit('invite.created', pg_temp.uid('U-REQ'), '{}', 'b13:claim:1');
select private.emit('invite.accepted', pg_temp.uid('U-REQ'), '{}', 'b13:claim:2');

-- T-OUT-1: a rolled-back event leaves no inbox row, no outbox row and no queued wake.
savepoint t_out_1;
select private.emit('request.created', pg_temp.uid('U-ACC'), '{}', 'b13:rolled-back');
rollback to savepoint t_out_1;
select is(pg_temp.inbox('b13:rolled-back') + coalesce((pg_temp.outbox('b13:rolled-back')).id, 0), 0::bigint,
  'a rolled-back event leaves nothing (T-OUT-1)');

-- ---------------------------------------------------------------------------------------------------------
-- register_push_token and unregister_push_token (03 §4.1; 08 §6.3, §14).
select is(pg_temp.run_as('U-INV', $$select public.register_push_token('ExponentPushToken[b13-inv]', 'android', '1.2.3')$$),
  '{"registered": true}', 'a member registers a token');
select is((select jsonb_build_object('user', t.user_id, 'platform', t.platform, 'provider', t.provider,
    'app_version', t.app_version) from public.push_tokens as t where t.token = 'ExponentPushToken[b13-inv]'),
  jsonb_build_object('user', pg_temp.uid('U-INV'), 'platform', 'android', 'provider', 'expo', 'app_version', '1.2.3'),
  'the row holds the caller, the platform, the provider and the app version');
select is(pg_temp.run_as('U-INV', $$select public.register_push_token('ExpoPushToken[b13-inv2]', 'ios', '1.2.3')$$),
  '{"registered": true}', 'the ExpoPushToken[...] form is an Expo token too');
select is(pg_temp.error_of($$select tests.authenticate_as('U-INV'); select public.register_push_token('fcm:abc', 'android', '1.0.0')$$),
  pg_temp.invalid('token', 'format'), 'a token that is not an Expo token is refused');
select is(pg_temp.error_of($$select tests.authenticate_as('U-INV'); select public.register_push_token('ExponentPushToken[]', 'android', '1.0.0')$$),
  pg_temp.invalid('token', 'format'), 'an empty Expo token is refused');
select is(pg_temp.error_of(format($$select tests.authenticate_as('U-INV'); select public.register_push_token(%L, 'android', '1.0.0')$$,
    'ExponentPushToken[' || repeat('a', 240) || ']')),
  pg_temp.invalid('token', 'format'), 'a token over 255 characters is refused');
select is(pg_temp.error_of($$select tests.authenticate_as('U-INV'); select public.register_push_token('ExponentPushToken[b13-x]', null, '1.0.0')$$),
  pg_temp.invalid('platform', 'required'), 'the platform is required');
select is(pg_temp.error_of($$select tests.authenticate_as('U-INV'); select public.register_push_token('ExponentPushToken[b13-x]', 'android', '1.0')$$),
  pg_temp.invalid('app_version', 'format'), 'the app version is x.y.z');

update public.push_tokens set last_seen_at = now() - interval '30 days' where token = 'ExponentPushToken[b13-inv]';
select pg_temp.run_as('U-REQ', $$select public.register_push_token('ExponentPushToken[b13-inv]', 'ios', '1.3.0')$$);
select is((select jsonb_build_object('user', t.user_id, 'platform', t.platform, 'seen', t.last_seen_at = now())
    from public.push_tokens as t where t.token = 'ExponentPushToken[b13-inv]'),
  jsonb_build_object('user', pg_temp.uid('U-REQ'), 'platform', 'ios', 'seen', true),
  'a token another member holds moves to the caller (a shared device) and is seen now');
select is((select count(*) from public.push_tokens as t where t.token = 'ExponentPushToken[b13-inv]'), 1::bigint,
  'still one row for that token');

select pg_temp.run_as('U-PIN', format($$select public.register_push_token(%L, 'android', '1.0.0')$$,
  'ExponentPushToken[b13-pin-' || g || ']')) from generate_series(1, 10) as g;
select is((select count(*) from public.push_tokens as t where t.user_id = pg_temp.uid('U-PIN')), 10::bigint,
  'ten registrations in a day pass');
select is(pg_temp.run_as('U-PIN', $$select public.register_push_token('ExponentPushToken[b13-pin-11]', 'android', '1.0.0')$$) ->> 'message',
  'rate_limited', 'the eleventh in the same Beirut day is rate_limited (08 §14: limits.push_tokens_per_day)');
-- Round 1 (finding 2): the app re-registers its token at each boot (05 §10.2), so a refresh of the caller's own
-- token is not a registration the limit counts; a new token, or one moved from another member, is.
select is((select array_agg(distinct pg_temp.run_as('U-BLK',
    $$select public.register_push_token('ExponentPushToken[b13-same]', 'android', '1.0.0')$$)::text)
    from generate_series(1, 12)),
  array['{"registered": true}'], 'twelve boots re-registering the caller''s own token in a day are never rate_limited');
select is((select count(*) from public.push_tokens as t where t.token = 'ExponentPushToken[b13-same]'), 1::bigint,
  'and they hold one row');
select is((select sum(r.hits)::int from private.rate_limit_counters as r where r.action like 'register_push_token@%'
    and r.subject = pg_temp.uid('U-BLK')::text), 1,
  'the first registration of that token counted once, the eleven refreshes not at all');

update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid('U-CXL');
select is(pg_temp.run_as('U-CXL', $$select public.register_push_token('ExponentPushToken[b13-cxl]', 'android', '1.0.0')$$) ->> 'message',
  'account_inactive', 'a member being deleted may not register (03 §4.1: not deleted)');

select is(pg_temp.run_as('U-ACC', $$select public.unregister_push_token('ExponentPushToken[b13-inv]')$$),
  '{"removed": false}', 'unregister leaves another member''s token alone');
select is(pg_temp.run_as('U-REQ', $$select public.unregister_push_token('ExponentPushToken[b13-inv]')$$),
  '{"removed": true}', 'and deletes the caller''s own (at logout)');
select is((select count(*) from public.push_tokens as t where t.token = 'ExponentPushToken[b13-inv]'), 0::bigint,
  'the row is gone');
select is(pg_temp.run_as('U-REQ', $$select public.unregister_push_token('ExponentPushToken[b13-inv]')$$),
  '{"removed": false}', 'a second unregister is a no-op (natural idempotency)');
select is(pg_temp.error_of($$select tests.authenticate_as('U-REQ'); select public.unregister_push_token(null)$$),
  pg_temp.invalid('token', 'format'), 'a missing token is refused');

-- ---------------------------------------------------------------------------------------------------------
-- svc.outbox_claim (03 §3.20 step 3): due rows only, set sending with one more attempt, each claimed once.
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_claim(0)$$),
  pg_temp.invalid('batch', 'range'), 'a batch of 0 is refused');
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_claim(101)$$),
  pg_temp.invalid('batch', 'range'), 'a batch over 100 is refused (Expo''s maximum per request)');
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_claim(null)$$),
  pg_temp.invalid('batch', 'range'), 'a null batch is refused');

-- U-ACC's token goes, so its pending rows have no device left; U-REQ's two quiet rows are not due yet.
delete from public.push_tokens where token = 'ExponentPushToken[b13-acc]';
create temporary table claimed on commit drop as
select pg_temp.run_as('svc', $$select svc.outbox_claim(100)$$) as v;
select is((select jsonb_array_length(c.v) from claimed as c), 3,
  'the due rows with a token are claimed: U-DRV''s fixture row and U-REQ''s two');
select is((select array_agg(e ->> 'type' order by (e ->> 'id')::bigint) from claimed as c, jsonb_array_elements(c.v) as e),
  array['request.created', 'invite.created', 'invite.accepted'], 'in id order');
select is((select array_agg(k order by k) from claimed as c, jsonb_array_elements(c.v) as e, jsonb_object_keys(e) as k
    where (e ->> 'id')::bigint = (pg_temp.outbox('b13:claim:1')).id),
  array['attempt', 'collapse_key', 'deep_link', 'generic_key', 'id', 'notification_id', 'priority', 'role', 'tokens', 'trip_at', 'type'],
  'a claimed row carries ids, keys, tokens and the trip''s time and role (B34), never the inbox ctx (03 §3.20)');
select is((select e -> 'tokens' -> 0 ->> 'token' from claimed as c, jsonb_array_elements(c.v) as e
    where (e ->> 'id')::bigint = (pg_temp.outbox('b13:claim:1')).id),
  'ExponentPushToken[b13-req]', 'with the recipient''s tokens');
select is((select jsonb_build_object('status', o.status, 'attempts', o.attempts, 'claimed', o.claimed_at = now())
    from private.notification_outbox as o where o.dedupe_key = 'b13:claim:1'),
  '{"status": "sending", "attempts": 1, "claimed": true}', 'a claimed row is sending, with one attempt more');
select is((select (e ->> 'attempt')::int from claimed as c, jsonb_array_elements(c.v) as e
    where (e ->> 'id')::bigint = (pg_temp.outbox('b13:claim:1')).id), 1,
  'and carries that attempt, the claim''s token its result is marked with (round 1, finding 1)');
select is(array[(pg_temp.outbox('b13:quiet:low')).status, (pg_temp.outbox('b13:quiet:high')).status],
  array['pending', 'pending']::public.outbox_status[], 'rows not due yet stay pending');
select is((select jsonb_build_object('status', o.status, 'error', o.last_error)
    from private.notification_outbox as o where o.dedupe_key = 'b13:acc:2'),
  '{"status": "cancelled", "error": "no_token"}', 'a due row whose recipient has no token left is cancelled');
select is(pg_temp.run_as('svc', $$select svc.outbox_claim(100)$$), '[]', 'a second claim finds nothing: each row is claimed once');

-- svc.outbox_mark (03 §3.20 steps 3-4): only sending rows move, once; back-off 2^attempts minutes; dead at 6.
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_mark('{}')$$),
  pg_temp.invalid('results', 'array'), 'results are an array');
select is(pg_temp.error_of(format($$select tests.authenticate_as('svc'); select svc.outbox_mark(%L)$$,
    (select jsonb_agg(jsonb_build_object('id', g, 'ok', true)) from generate_series(1, 101) as g))),
  pg_temp.invalid('results', 'array'), 'of at most 100 rows');
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_mark('[{"ok": true}]')$$),
  pg_temp.invalid('results', 'id_and_ok'), 'each with an integer id');
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_mark('[{"id": 1, "ok": "yes"}]')$$),
  pg_temp.invalid('results', 'id_and_ok'), 'and a boolean ok');
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_mark('[{"id": 1, "ok": false, "error": "Karim says hi"}]')$$),
  pg_temp.invalid('results', 'error_code'), 'an error is a code, never a payload echo (02 §6.6.2)');
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_mark('[{"id": 1, "ok": true, "tickets": [{"id": "a b"}]}]')$$),
  pg_temp.invalid('results', 'tickets'), 'tickets are {id, token_id} with a plain id');
-- Round 1 (finding 5): a ticket that lacks id or token_id is refused, not let through by a null comparison.
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_mark('[{"id": 1, "ok": true, "tickets": [{"id": "tk", "bogus": "x"}]}]'); reset role$$),
  pg_temp.invalid('results', 'tickets'), 'a ticket without a token_id is refused');
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_mark('[{"id": 1, "ok": true, "tickets": [{"token_id": "5b000000-0000-4000-8000-000000000002", "x": "y"}]}]'); reset role$$),
  pg_temp.invalid('results', 'tickets'), 'a ticket without an id is refused');
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_mark('[{"id": 1, "ok": true, "tickets": [{"id": 7, "token_id": "5b000000-0000-4000-8000-000000000002"}]}]'); reset role$$),
  pg_temp.invalid('results', 'tickets'), 'a ticket id is a string');
-- Round 1 (finding 1): each result names the attempt of the claim it answers.
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_mark('[{"id": 1, "ok": true}]'); reset role$$),
  pg_temp.invalid('results', 'attempt'), 'a result without its claim''s attempt is refused');
select is(pg_temp.error_of($$select tests.authenticate_as('svc'); select svc.outbox_mark('[{"id": 1, "attempt": "1", "ok": true}]'); reset role$$),
  pg_temp.invalid('results', 'attempt'), 'the attempt is an integer');
-- (Each of these ends in `reset role`, so a check that raises nothing gives the owner back; and its claims.)
select pg_catalog.set_config('request.jwt.claims', '', true);

select is(pg_temp.run_as('svc', format($$select svc.outbox_mark('[{"id": %s, "attempt": 1, "ok": true, "tickets": [{"id": "tk-1", "token_id": "%s"}]}]')$$,
    (pg_temp.outbox('b13:claim:1')).id,
    (select t.id from public.push_tokens as t where t.token = 'ExponentPushToken[b13-req]'))),
  '{"marked": 1, "skipped": 0}', 'an accepted send is marked');
select is((select jsonb_build_object('status', o.status, 'sent', o.sent_at = now(), 'tickets', o.ticket_ids -> 0 ->> 'id',
    'claimed_at', o.claimed_at) from private.notification_outbox as o where o.dedupe_key = 'b13:claim:1'),
  '{"status": "sent", "sent": true, "tickets": "tk-1", "claimed_at": null}', 'sent, with its ticket');
select is(pg_temp.run_as('svc', format($$select svc.outbox_mark('[{"id": %s, "attempt": 1, "ok": false, "retry": true, "error": "http_503"}]')$$,
    (pg_temp.outbox('b13:claim:1')).id)),
  '{"marked": 0, "skipped": 1}', 'a second mark of the same row changes nothing (a retried mark)');
select is((pg_temp.outbox('b13:claim:1')).status, 'sent'::public.outbox_status, 'the row stays sent');

select is(pg_temp.run_as('svc', format($$select svc.outbox_mark('[{"id": %s, "attempt": 1, "ok": false, "retry": true, "error": "http_503"}]')$$,
    (pg_temp.outbox('b13:claim:2')).id)),
  '{"marked": 1, "skipped": 0}', 'a retryable failure is marked');
select is((select jsonb_build_object('status', o.status, 'next', o.next_attempt_at - now(), 'error', o.last_error)
    from private.notification_outbox as o where o.dedupe_key = 'b13:claim:2'),
  '{"status": "failed", "next": "00:02:00", "error": "http_503"}', 'failed, tried again after 2^1 minutes (T-OUT-4)');
update private.notification_outbox set status = 'sending', attempts = 6 where dedupe_key = 'b13:claim:2';
select pg_temp.run_as('svc', format($$select svc.outbox_mark('[{"id": %s, "attempt": 6, "ok": false, "retry": true, "error": "http_429"}]')$$,
  (pg_temp.outbox('b13:claim:2')).id));
select is((pg_temp.outbox('b13:claim:2')).status, 'dead'::public.outbox_status, 'a sixth failed attempt is dead (notify.max_attempts)');
select is((select o.status from private.notification_outbox as o
    where o.notification_id = 'a1300000-0000-4000-8000-000000000001'), 'sending'::public.outbox_status, 'U-DRV''s row is still sending');
select pg_temp.run_as('svc', format($$select svc.outbox_mark('[{"id": %s, "attempt": %s, "ok": false, "retry": false, "error": "MessageTooBig"}]')$$,
  (select o.id from private.notification_outbox as o where o.notification_id = 'a1300000-0000-4000-8000-000000000001'),
  (select o.attempts from private.notification_outbox as o where o.notification_id = 'a1300000-0000-4000-8000-000000000001')));
select is((select o.status from private.notification_outbox as o where o.notification_id = 'a1300000-0000-4000-8000-000000000001'),
  'dead'::public.outbox_status, 'a failure that is not retryable is dead at once');

-- 50 retried sends give 0 duplicates, at the database boundary (B13 Done-when (2); the fake Expo Push server
-- run is B13b): 50 events each emitted twice, a first round that fails, the retry, and every mark sent twice.
delete from private.notification_outbox;
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-UNR'), 'ExponentPushToken[b13-unr]', 'android', '1.0.0');
select private.emit('request.created', pg_temp.uid('U-UNR'), '{}', 'b13:fifty:' || g) from generate_series(1, 50) as g;
select private.emit('request.created', pg_temp.uid('U-UNR'), '{}', 'b13:fifty:' || g) from generate_series(1, 50) as g;
select is((select count(*) from private.notification_outbox), 50::bigint, '50 events emitted twice give 50 outbox rows');
create temporary table round1 on commit drop as select pg_temp.run_as('svc', $$select svc.outbox_claim(100)$$) as v;
select pg_temp.run_as('svc', format($$select svc.outbox_mark(%L)$$, (select jsonb_agg(jsonb_build_object(
  'id', (e ->> 'id')::bigint, 'attempt', (e ->> 'attempt')::int, 'ok', false, 'retry', true, 'error', 'http_503'))
  from round1 as r, jsonb_array_elements(r.v) as e)));
update private.notification_outbox set next_attempt_at = now() where status = 'failed'; -- two minutes pass
create temporary table round2 on commit drop as select pg_temp.run_as('svc', $$select svc.outbox_claim(100)$$) as v;
create temporary table marks on commit drop as select (select jsonb_agg(jsonb_build_object(
  'id', (e ->> 'id')::bigint, 'attempt', (e ->> 'attempt')::int, 'ok', true,
  'tickets', jsonb_build_array(jsonb_build_object('id', 'tk-' || (e ->> 'id'),
  'token_id', e -> 'tokens' -> 0 ->> 'id')))) from round2 as r, jsonb_array_elements(r.v) as e) as v;
select is(pg_temp.run_as('svc', format($$select svc.outbox_mark(%L)$$, (select m.v from marks as m))),
  '{"marked": 50, "skipped": 0}', 'the retry round sends all 50');
select is(pg_temp.run_as('svc', format($$select svc.outbox_mark(%L)$$, (select m.v from marks as m))),
  '{"marked": 0, "skipped": 50}', 'the same marks again change nothing');
select is(pg_temp.run_as('svc', $$select svc.outbox_claim(100)$$), '[]', 'nothing is left to claim');
select is((select jsonb_build_object('sent', count(*) filter (where o.status = 'sent'),
    'tickets', sum(jsonb_array_length(o.ticket_ids)), 'attempts', sum(o.attempts)) from private.notification_outbox as o),
  '{"sent": 50, "tickets": 50, "attempts": 100}', '50 sent, one ticket each, two attempts each: 0 duplicates');

-- Round 1 (finding 1): a late result of a claim the sweep reset never lands on the claim after it. Claim A
-- hangs, the sweep puts the row back after 5 minutes (03 §3.20 step 5), claim B takes it; A answers last.
select private.emit('request.created', pg_temp.uid('U-UNR'), '{}', 'b13:stale');
create temporary table claim_a on commit drop as select pg_temp.run_as('svc', $$select svc.outbox_claim(100)$$) as v;
update private.notification_outbox set claimed_at = now() - interval '6 minutes' where dedupe_key = 'b13:stale';
select private.job_outbox_sweep(now());
create temporary table claim_b on commit drop as select pg_temp.run_as('svc', $$select svc.outbox_claim(100)$$) as v;
select is(array[(select (c.v -> 0 ->> 'attempt')::int from claim_a as c), (select (c.v -> 0 ->> 'attempt')::int from claim_b as c)],
  array[1, 2], 'the two claims of the row carry attempts 1 and 2');
select is(pg_temp.run_as('svc', format($$select svc.outbox_mark('[{"id": %s, "attempt": 1, "ok": false, "error": "InvalidCredentials"}]')$$,
    (pg_temp.outbox('b13:stale')).id)),
  '{"marked": 0, "skipped": 1}', 'claim A''s late result is skipped');
select is((pg_temp.outbox('b13:stale')).status, 'sending'::public.outbox_status, 'so claim B''s row is still sending');
select is(pg_temp.run_as('svc', format($$select svc.outbox_mark('[{"id": %s, "attempt": 2, "ok": true, "tickets": [{"id": "tk-stale", "token_id": "%s"}]}]')$$,
    (pg_temp.outbox('b13:stale')).id, (select t.id from public.push_tokens as t where t.token = 'ExponentPushToken[b13-unr]'))),
  '{"marked": 1, "skipped": 0}', 'claim B''s result is marked');
select is((select jsonb_build_object('status', o.status, 'attempts', o.attempts, 'error', o.last_error)
    from private.notification_outbox as o where o.dedupe_key = 'b13:stale'),
  '{"status": "sent", "attempts": 2, "error": null}', 'the row is sent, as claim B delivered it');

-- svc.push_receipts_due and svc.prune_push_token (03 §3.20 steps 4-5): tickets sent 15 to 30 minutes ago, once.
-- The devices registered before these pushes were sent (this transaction registered them at now()).
update public.push_tokens set last_seen_at = now() - interval '1 day';
update private.notification_outbox set sent_at = now() - interval '20 minutes' where dedupe_key = 'b13:fifty:1';
update private.notification_outbox set sent_at = now() - interval '70 minutes' where dedupe_key = 'b13:fifty:2';
update private.notification_outbox set sent_at = now() - interval '5 minutes' where dedupe_key <> 'b13:fifty:1'
  and dedupe_key <> 'b13:fifty:2';
select is(pg_temp.run_as('svc', $$select svc.push_receipts_due()$$),
  jsonb_build_array(jsonb_build_object('ticket_id', 'tk-' || (pg_temp.outbox('b13:fifty:1')).id, 'token', 'ExponentPushToken[b13-unr]')),
  'only the ticket sent 20 minutes ago is due (15 min after sending, before the next run''s window)');
-- Round 1 (finding 3): a run that reaches the function up to 5 minutes later after its tick than the run before
-- it still reads the tickets that run's window ended on: the windows overlap by 5 minutes.
update private.notification_outbox set sent_at = now() - interval '32 minutes' where dedupe_key = 'b13:fifty:8';
select is((select count(*) from jsonb_array_elements(pg_temp.run_as('svc', $$select svc.push_receipts_due()$$)) as e
    where e ->> 'ticket_id' = 'tk-' || (pg_temp.outbox('b13:fifty:8')).id), 1::bigint,
  'a ticket sent 32 minutes ago is still due (the windows overlap by 5 minutes)');
select is(private.job_push_receipts(now()), 2, 'and the job counts it with the 20-minute one (the same window)');
-- A run Expo failed (503, a time-out): the next one, 15 minutes later, still reads its tickets.
update private.notification_outbox set sent_at = now() - interval '50 minutes' where dedupe_key = 'b13:fifty:8';
select is(array[(select count(*) from jsonb_array_elements(pg_temp.run_as('svc', $$select svc.push_receipts_due()$$)) as e
      where e ->> 'ticket_id' = 'tk-' || (pg_temp.outbox('b13:fifty:8')).id), private.job_push_receipts(now())::bigint],
  array[1, 2]::bigint[], 'a ticket sent 50 minutes ago is still due, and the job wakes for it');
update private.notification_outbox set sent_at = now() - interval '5 minutes' where dedupe_key = 'b13:fifty:8';
-- The app registered the same token again after the push: the old receipt says nothing about it any more.
update public.push_tokens set last_seen_at = now() - interval '2 minutes' where token = 'ExponentPushToken[b13-unr]';
select is(pg_temp.run_as('svc', $$select svc.push_receipts_due()$$), '[]',
  'a token seen since the push was sent is not judged by that push''s receipt');
update public.push_tokens set last_seen_at = now() - interval '1 day' where token = 'ExponentPushToken[b13-unr]';
select is(pg_temp.run_as('svc', $$select to_jsonb(svc.prune_push_token('ExponentPushToken[b13-unr]'))$$), 'true',
  'DeviceNotRegistered prunes the token');
select is(pg_temp.run_as('svc', $$select to_jsonb(svc.prune_push_token('ExponentPushToken[b13-unr]'))$$), 'false',
  'a second prune finds nothing');
select is(pg_temp.run_as('svc', $$select svc.push_receipts_due()$$), '[]', 'a ticket whose token is gone is not due');

-- ---------------------------------------------------------------------------------------------------------
-- The wake (01 §10.1, row 16 of 01 §4 amended): pg_net to the Edge Function, only when Vault holds the
-- address and the secret, with a signed timestamp instead of the secret itself.
select is(pg_temp.error_of($$select private.call_function('trip-quotes')$$), pg_temp.invalid('name', 'catalogue'),
  'only the names of the catalogue are woken (notify-dispatch, push-receipts, export-sweep, trip-quote)');
select ok(private.call_function('notify-dispatch') is null, 'without Vault entries nothing is queued');
select is(pg_temp.queued('notify-dispatch'), 0::bigint, 'and the queue is empty');
select vault.create_secret('ftp://functions.test', 'internal_functions_url', 'B13a pgTAP only; rolled back');
select vault.create_secret('fictitious-b13a-secret', 'internal_functions_secret', 'B13a pgTAP only; rolled back');
select ok(private.call_function('notify-dispatch') is null, 'an address that is not http(s) wakes nothing');
select vault.update_secret((select s.id from vault.secrets as s where s.name = 'internal_functions_url'),
  'http://functions.test/functions/v1/');
select ok(private.call_function('notify-dispatch') is null, 'nor a secret under 32 characters (01 §6.2: 32+ random bytes)');
select vault.update_secret((select s.id from vault.secrets as s where s.name = 'internal_functions_secret'),
  'fictitious-b13a-secret-of-forty-characters');
select ok(private.call_function('notify-dispatch') is not null, 'with both, notify-dispatch is woken');
select is((select jsonb_build_object('url', q.url, 'method', q.method, 'secret_sent', q.headers::text like '%fictitious%',
    'auth', q.headers ->> 'x-internal-auth' ~ '^v1:[0-9]+:[0-9a-f]{64}$') from net.http_request_queue as q
    order by q.id desc limit 1),
  '{"url": "http://functions.test/functions/v1/notify-dispatch", "method": "POST", "secret_sent": false, "auth": true}',
  'a POST to <address>/notify-dispatch with a signed timestamp, never the secret (the pg_net queue is readable)');
select is((select q.headers ->> 'x-internal-auth' from net.http_request_queue as q order by q.id desc limit 1),
  (select 'v1:' || split_part(q.headers ->> 'x-internal-auth', ':', 2) || ':' || encode(extensions.hmac(
    'notify-dispatch:' || split_part(q.headers ->> 'x-internal-auth', ':', 2),
    'fictitious-b13a-secret-of-forty-characters', 'sha256'), 'hex') from net.http_request_queue as q order by q.id desc limit 1),
  'the signature is HMAC-SHA256(secret, name '':'' timestamp)');
delete from net.http_request_queue;
select private.emit('request.created', pg_temp.uid('U-REQ'), '{}', 'b13:wake:now');
select is(pg_temp.queued('notify-dispatch'), 1::bigint, 'an outbox row due now wakes notify-dispatch once (after commit)');
select private.emit('rating.requested', pg_temp.uid('U-REQ'), '{}', 'b13:wake:later', '2030-01-10 21:30:00+00');
select is(pg_temp.queued('notify-dispatch'), 1::bigint, 'a row deferred by quiet hours wakes nothing');

-- private.job_outbox_sweep (03 §6, PLAN F5): stuck rows back to pending after 5 minutes, dead after 6 attempts,
-- and a wake when due rows exist; one job_runs row.
delete from net.http_request_queue;
update private.notification_outbox set status = 'sending', claimed_at = now() - interval '6 minutes', attempts = 1
  where dedupe_key = 'b13:fifty:3';
update private.notification_outbox set status = 'sending', claimed_at = now() - interval '4 minutes', attempts = 1
  where dedupe_key = 'b13:fifty:4';
update private.notification_outbox set status = 'sending', claimed_at = now() - interval '6 minutes', attempts = 6
  where dedupe_key = 'b13:fifty:5';
update private.notification_outbox set status = 'failed', attempts = 6 where dedupe_key = 'b13:fifty:6';
create temporary table runs_before on commit drop as select coalesce(max(r.id), 0) as id from private.job_runs as r;
select is(private.job_outbox_sweep(now()), 3, 'the sweep moves three rows');
select is(array[(pg_temp.outbox('b13:fifty:3')).status, (pg_temp.outbox('b13:fifty:4')).status,
    (pg_temp.outbox('b13:fifty:5')).status, (pg_temp.outbox('b13:fifty:6')).status],
  array['pending', 'sending', 'dead', 'dead']::public.outbox_status[],
  'stuck over 5 minutes: pending again; under 5: left; at 6 attempts: dead');
select is((select jsonb_build_object('rows', r.rows, 'finished', r.finished_at is not null, 'error', r.error)
    from private.job_runs as r where r.job = 'outbox-sweep' and r.id > (select b.id from runs_before as b)
    and r.rows = 3),
  '{"rows": 3, "finished": true, "error": null}', 'one job_runs row (the cron runs, committed meanwhile, move none)');
select is(pg_temp.queued('notify-dispatch'), 1::bigint, 'due rows exist, so it wakes notify-dispatch');
delete from net.http_request_queue;
update private.notification_outbox set status = 'sent' where status in ('pending', 'failed');
select private.job_outbox_sweep(now());
select is(pg_temp.queued('notify-dispatch'), 0::bigint, 'with nothing due it wakes nothing');

-- private.job_push_receipts (03 §6): wakes push-receipts when tickets are due.
update private.notification_outbox set sent_at = now() - interval '20 minutes', ticket_ids = '[{"id": "tk-r"}]'
  where dedupe_key = 'b13:fifty:7';
select is(private.job_push_receipts(now()), 2, 'two rows hold tickets sent 15 to 30 minutes ago');
select is(pg_temp.queued('push-receipts'), 1::bigint, 'so push-receipts is woken once');
select is((select count(*) from private.job_runs as r where r.job = 'push-receipts'
    and r.id > (select b.id from runs_before as b) and r.rows = 2), 1::bigint, 'with its job_runs row');

select * from finish();
rollback;
