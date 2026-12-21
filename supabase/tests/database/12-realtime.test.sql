-- B12 (design 01 §12; 02 §7.2; 03 §1.7; 08 §6.8, PT-RT-01 user part): the policy on realtime.messages and
-- private.broadcast. Realtime authorises a join by reading realtime.messages as the joining member, with the
-- topic in the setting realtime.topic (realtime.topic()); this file reads the same way. The `user:` branch is
-- this file's; `trip:` came in B28 (20-trip-read proves it), `conversation:` in B35 (35-conversation-topic) and
-- `live:` in B38a part 2 (49-live-topic), each as its own branch. Who may
-- execute private.broadcast is the generated matrix (supabase/tests/rpc/private-helpers.test.sql). The live
-- joins (a refused public join, the token refresh, the latency) are the integration suite (pnpm int:test).
-- Fictitious people only (the personas of 08 §7.1); everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(49);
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

-- The messages a persona reads as Realtime's join check does: the topic in realtime.topic, the rows of that
-- topic and extension. One probe row is written as the owner first, as Realtime writes its own probe. Returns
-- the count as text, or the SQLSTATE when the read is refused. It all runs in a subtransaction that rolls back.
create function pg_temp.reads(p_code text, p_topic text, p_extension text default 'broadcast') returns text
language plpgsql
as $$
declare
  v_state text;
  v_message text;
begin
  begin
    insert into realtime.messages (topic, extension, event, payload, private)
    values (p_topic, p_extension, 'probe', '{}', true);
    perform tests.authenticate_as(p_code);
    perform pg_catalog.set_config('realtime.topic', p_topic, true);
    raise exception using errcode = 'P0U01', message = (
      select count(*)::text from realtime.messages as m where m.topic = p_topic and m.extension = p_extension);
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  return case when v_state = 'P0U01' then v_message else v_state end;
end;
$$;

-- What a persona reads of realtime.messages with no topic filter of its own, the topic in realtime.topic: one
-- probe row on that topic and one on another topic are written as the owner first. Returns how many visible
-- rows belong to another topic, as text (Round 1 of the B12 review: the policy must tie the row's own topic to
-- realtime.topic, not only the setting to the caller). It all runs in a subtransaction that rolls back.
create function pg_temp.reads_elsewhere(p_code text, p_topic text, p_other text) returns text
language plpgsql
as $$
declare
  v_state text;
  v_message text;
begin
  begin
    insert into realtime.messages (topic, extension, event, payload, private)
    values (p_topic, 'broadcast', 'probe', '{}', true), (p_other, 'broadcast', 'probe', '{}', true);
    perform tests.authenticate_as(p_code);
    perform pg_catalog.set_config('realtime.topic', p_topic, true);
    raise exception using errcode = 'P0U01', message = (
      select count(*)::text from realtime.messages as m where m.topic is distinct from p_topic);
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  return case when v_state = 'P0U01' then v_message else v_state end;
end;
$$;

-- The rows private.broadcast wrote, as the owner.
create function pg_temp.sent(p_topic text) returns bigint
language sql stable as $$
  select count(*) from realtime.messages as m where m.topic = p_topic
$$;

-- ---------------------------------------------------------------------------------------------------------
-- The policies, exactly: one SELECT policy for authenticated, and no INSERT, UPDATE or DELETE policy (08 §6.8:
-- on `user:` only the database sends; the one client send, the driver's on `live:`, is realtime_insert, 49-live-topic).
select ok((select c.relrowsecurity from pg_catalog.pg_class as c where c.oid = 'realtime.messages'::regclass),
  'RLS is on for realtime.messages');
select is(
  (select string_agg(concat_ws(' ', p.policyname, p.cmd, p.roles::text, p.permissive), ', ' order by p.policyname)
    from pg_catalog.pg_policies as p where p.schemaname = 'realtime' and p.tablename = 'messages'),
  'realtime_insert INSERT {authenticated} PERMISSIVE, realtime_select SELECT {authenticated} PERMISSIVE',
  'realtime.messages has two policies: the SELECT and the driver''s live: INSERT, to authenticated (02 §7.2)');
select ok((select p.qual from pg_catalog.pg_policies as p
    where p.schemaname = 'realtime' and p.tablename = 'messages' and p.policyname = 'realtime_select')
    ~ 'live:', 'the live: branch came in B38a part 2 (trip: in B28, conversation: in B35)');

-- Who reads a user: topic: that user only (02 §7.2, 08 §6.8; PT-RT-01, the user part).
select is(pg_temp.reads('U-DRV', 'user:' || pg_temp.uid('U-DRV')), '1', 'a member reads their own user: topic');
select is(pg_temp.reads('U-ACC', 'user:' || pg_temp.uid('U-ACC')), '1', 'so does another member, on theirs');
select is(pg_temp.reads('U-ACC', 'user:' || pg_temp.uid('U-DRV')), '0',
  'a member reads nothing on another member''s user: topic (PT-RT-01)');
select is(pg_temp.reads('MOD', 'user:' || pg_temp.uid('U-DRV')), '0', 'nor does a moderator: no staff branch');
select is(pg_temp.reads('ADM', 'user:' || pg_temp.uid('U-DRV')), '0', 'nor an admin');
select is(pg_temp.reads('anon', 'user:' || pg_temp.uid('U-DRV')), '0', 'nor anon');
-- account.changed must reach a member whose account changed, so the branch checks no account state (03 §1.7).
select is(pg_temp.reads('U-SUS', 'user:' || pg_temp.uid('U-SUS')), '1', 'a suspended member reads their own topic');
select is(pg_temp.reads('U-BAN', 'user:' || pg_temp.uid('U-BAN')), '1', 'so does a banned one');
select is(pg_temp.reads('U-NEW', 'user:' || pg_temp.uid('U-NEW')), '1', 'and one not yet onboarded');

-- Only the exact topic: one prefix, the canonical lower-case uuid, nothing after it, broadcast only.
select is(pg_temp.reads('U-DRV', 'user:' || upper(pg_temp.uid('U-DRV')::text)), '0', 'an upper-case uuid is refused');
select is(pg_temp.reads('U-DRV', 'USER:' || pg_temp.uid('U-DRV')), '0', 'an upper-case prefix is refused');
select is(pg_temp.reads('U-DRV', 'user:' || pg_temp.uid('U-DRV') || ':x'), '0', 'a suffix is refused');
select is(pg_temp.reads('U-DRV', 'user: ' || pg_temp.uid('U-DRV')), '0', 'a space is refused');
select is(pg_temp.reads('U-DRV', 'conversation:' || pg_temp.uid('U-DRV')), '0',
  'another prefix with the member''s own id is refused');
select is(pg_temp.reads('U-DRV', 'user:' || pg_temp.uid('U-DRV'), 'presence'), '0',
  'presence is refused on the own topic (08 §6.8: no presence policy)');
-- The row's own topic counts, not only the setting: a read with no topic filter of its own sees nothing of
-- another member's topic (Round 1 of the B12 review; 02 §7.2 amended).
select is(pg_temp.reads_elsewhere('U-ACC', 'user:' || pg_temp.uid('U-ACC'), 'user:' || pg_temp.uid('U-DRV')), '0',
  'a member on their own topic reads no row of another member''s topic, even without a topic filter');

-- No client sends on user: (08 §6.8 "nobody (server sends)").
select is(tests.call_as('U-DRV', format(
    $$insert into realtime.messages (topic, extension, event, payload, private) values (%L, 'broadcast', 'x', '{}', true)$$,
    'user:' || pg_temp.uid('U-DRV'))),
  '42501:new row violates row-level security policy for table "messages"',
  'a member cannot send on their own user: topic');

-- ---------------------------------------------------------------------------------------------------------
-- private.broadcast(topic, event, payload) (03 §1.7; 02 §7.2, 08 §6.8: ids and states only).
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'notification.created', jsonb_build_object('notification_id', %L::uuid))$$,
    'user:' || pg_temp.uid('U-DRV'), 'a1000000-0000-4000-8000-000000000001')),
  '{"state": "none"}', 'broadcast sends notification.created with an id');
select results_eq(
  format($$select m.event, m.private, m.extension, m.payload ->> 'notification_id'
    from realtime.messages as m where m.topic = %L$$, 'user:' || pg_temp.uid('U-DRV')),
  $$values ('notification.created'::text, true, 'broadcast'::text, 'a1000000-0000-4000-8000-000000000001'::text)$$,
  'as a private broadcast on the member''s topic, with the id');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"status": "suspended"}')$$,
    'user:' || pg_temp.uid('U-SUS'))),
  '{"state": "none"}', 'account.changed with its status');

select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'live.started', '{}')$$, 'wallet:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('topic', 'prefix'), 'a prefix without its policy branch is refused (wallet: has none)');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'pos', '{}')$$, 'live:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('event', 'catalogue'),
  'live: is sent by the database for live.ended only, never the driver''s pos (02 §7.2; 56-live-ended-broadcast)');
select is(pg_temp.error_of($$select private.broadcast('user:not-a-uuid', 'account.changed', '{}')$$),
  pg_temp.invalid('topic', 'format'), 'a topic that is not <prefix>:<uuid> is refused');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{}')$$, 'user:' || upper(pg_temp.uid('U-DRV')::text))),
  pg_temp.invalid('topic', 'format'), 'an upper-case uuid is refused (no member could receive it)');
select is(pg_temp.error_of($$select private.broadcast(null, 'account.changed', '{}')$$),
  pg_temp.invalid('topic', 'format'), 'a null topic is refused');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'message.created', '{}')$$, 'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('event', 'catalogue'), 'an event outside the topic''s list is refused (02 §7.2)');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '[1]')$$, 'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'object'), 'a payload that is not an object is refused');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"status": {"a": "b"}}')$$, 'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'a nested object is refused');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"eta": 33.8938}')$$, 'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'a number with a fraction is refused (a coordinate looks like one)');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"status": "See you at 7, Maya"}')$$,
    'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'free text is refused (no message body, 02 §7.2)');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"lat": 33}')$$, 'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'coordinate'), 'a coordinate key is refused, even with a whole number');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"Status": "active"}')$$, 'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'a key that is not a lower-case name is refused');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"a": 1, "b": 2, "c": 3, "d": 4, "e": 5, "f": 6, "g": 7, "h": 8, "i": 9}')$$,
    'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'size'), 'more than 8 keys are refused');
-- Each event's own keys and values only (Round 1 of the B12 review): notification.created carries its
-- notification_id, account.changed its status (an account_status), and nothing else that could hold a name or a
-- coordinate. Every refusal here is invalid_input, rule ids_and_states.
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"status": "maya"}')$$, 'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'a lower-case first name is not a state');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"status": "active", "driver": "maya", "passenger": "karim_haddad"}')$$,
    'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'a key outside the event''s list is refused (a name under it)');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"status": "active", "pickup_lat_e6": 33893800, "pickup_lng_e6": 35501800}')$$,
    'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'a fixed-point coordinate under another key name is refused');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"seq": 3}')$$, 'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'account.changed without its status is refused');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'notification.created', jsonb_build_object('notification_id', %L::uuid, 'seq', 1))$$,
    'user:' || pg_temp.uid('U-DRV'), 'a1000000-0000-4000-8000-000000000002')),
  pg_temp.invalid('payload', 'ids_and_states'), 'notification.created carries its id and nothing else');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'notification.created', '{"notification_id": "maya"}')$$,
    'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'a notification_id that is not a uuid is refused');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'notification.created', '{}')$$, 'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'notification.created without its id is refused');
-- account.changed carries its status only (05 §8, 02 §7.2; B12 pass 3): no counter or flag rides on it, so
-- no number at all, small or packed (a name or an e6 coordinate), reaches realtime.messages through it.
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"status": "active", "seq": 33893800035501800}')$$,
    'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'a packed lat and lng under seq is refused');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"status": "active", "seq": 3}')$$,
    'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'even a small seq is refused: the status is the only key');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"status": "active", "final": false}')$$,
    'user:' || pg_temp.uid('U-DRV'))),
  pg_temp.invalid('payload', 'ids_and_states'), 'a final flag is refused too');
select is(pg_temp.error_of(format(
    $$select private.broadcast(%L, 'account.changed', '{"status": "active"}')$$,
    'user:' || pg_temp.uid('U-NEW'))),
  '{"state": "none"}', 'the status alone is taken');
select is(pg_temp.sent('user:' || pg_temp.uid('U-DRV')), 1::bigint,
  'only the one valid call wrote a message on U-DRV''s topic: no refused call wrote one');

-- The broadcast reaches only its member: what private.broadcast wrote is read as Realtime reads it.
select is(pg_temp.reads('U-ACC', 'user:' || pg_temp.uid('U-SUS')), '0',
  'another member reads nothing of what was sent to U-SUS');

select * from finish();
rollback;
