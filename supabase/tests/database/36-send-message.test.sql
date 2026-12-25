-- B35 part 2a, send_message (design 03 §3.15, §4.8; 02 §6.5.2; 08 §9.3, §14; 05 M42): who may write in a thread,
-- what a message may hold, the limits, the idempotent client_msg_id, the read-only window, the block, and the
-- message.new notification; a suspended member reads the thread and cannot write (03 §3.15, §4.8; D-Q1 dropped).
-- Who may call it is the generated matrix (supabase/tests/rpc/send_message.test.sql). The broadcast is 1b's trigger.
-- Fictitious people and lines only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(48);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Calls send_message as a persona, then runs a probe as the owner: {ok, probe}, or {state, message, detail}.
-- The call is rolled back unless p_keep.
create function pg_temp.send(p_code text, p_conv text, p_body text, p_qr text default null, p_cmid uuid default null,
  p_probe text default 'select null::jsonb', p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    v := public.send_message(p_conv::uuid, p_body, p_qr, p_cmid);
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    execute p_probe into v_probe;
    v := jsonb_build_object('ok', v, 'probe', v_probe);
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- The error of a call: its message and, when there is one, its rule or reason ('ok' on success).
create function pg_temp.err(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok'
    else concat_ws(' ', p ->> 'message', coalesce(p #>> '{detail,rule}', p #>> '{detail,reason}')) end
$$;

-- 1. The function (03 §1.1): SECURITY DEFINER, an empty search_path, authenticated only.
select is((select p.prosecdef::text || ' ' || array_to_string(p.proconfig, ',') from pg_proc as p
  where p.oid = 'public.send_message(uuid, text, text, uuid)'::regprocedure), 'true search_path=""',
  'send_message is SECURITY DEFINER with an empty search_path');

-- 2. A text message (03 §4.8): stored trimmed, kind text, from the caller; the thread's last_message_at moves; the
-- other member gets message.new (push.message), keyed per conversation, recipient and 5 minutes, with no body.
create temp table sent1 as select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001',
  '  See you at 07:41.  ', null, null, $p$
  select jsonb_build_object(
    'row', (select row(m.kind, m.body, m.sender_id = pg_temp.uid('U-ACC'), m.quick_reply_code is null)::text
      from public.messages as m order by m.id desc limit 1),
    'last', (select c.last_message_at = (select max(created_at) from public.messages as m where m.conversation_id = c.id)
      from public.conversations as c where c.id = 'a3500000-0000-4000-8000-000000000001'),
    'note', (select jsonb_build_object('n', count(*), 'ctx', min(n.ctx::text),
        'key', bool_and(n.dedupe_key = 'msg:a3500000-0000-4000-8000-000000000001:' || pg_temp.uid('U-DRV') || ':'
          || floor(extract(epoch from now()) / 300)::bigint::text))
      from public.notifications as n where n.user_id = pg_temp.uid('U-DRV') and n.type = 'message.new'),
    'mine', (select count(*) from public.notifications as n where n.user_id = pg_temp.uid('U-ACC') and n.type = 'message.new'))
  $p$) as v;
select is(pg_temp.err((select v from sent1)), 'ok', 'U-ACC sends a line to C1');
select ok((select (v #>> '{ok,message_id}')::bigint > 0 and (v #>> '{ok,created_at}')::timestamptz is not null from sent1),
  'it returns {message_id, created_at}');
select is((select v #>> '{probe,row}' from sent1), '(text,"See you at 07:41.",t,t)', 'stored as text, trimmed, from U-ACC');
select is((select v #>> '{probe,last}' from sent1), 'true', 'the thread''s last_message_at is the new message''s time');
select is((select (v #>> '{probe,note,n}')::int from sent1), 1, 'U-DRV gets one message.new');
select is((select v #>> '{probe,note,ctx}' from sent1), '{"conversation_id": "a3500000-0000-4000-8000-000000000001"}',
  'its ctx is the conversation id alone, never the body (08 §9.3)');
select is((select v #>> '{probe,note,key}' from sent1), 'true', 'dedupe key msg:<conversation>:<recipient>:<5-minute slot>');
select is((select (v #>> '{probe,mine}')::int from sent1), 0, 'the sender is not told');

-- 3. Idempotent (02 §6.5.2 key; 05 M42 "sending the same message twice with one client_msg_id stores one row").
create temp table twice as select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'Once.', null,
  'b3500000-0000-4000-8000-000000000001', 'select null::jsonb', true) as a;
create temp table twice2 as select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'Once, edited.', null,
  'b3500000-0000-4000-8000-000000000001', $p$
  select to_jsonb((select count(*) from public.messages where client_msg_id = 'b3500000-0000-4000-8000-000000000001'))
  $p$) as b;
select is((select b #>> '{ok,message_id}' from twice2), (select a #>> '{ok,message_id}' from twice),
  'a repeat with the same client_msg_id returns the first message');
select is((select (b ->> 'probe')::int from twice2), 1, 'and stores one row');
select is(pg_temp.err(pg_temp.send('U-DRV', 'a3500000-0000-4000-8000-000000000001', 'Mine.', null,
  'b3500000-0000-4000-8000-000000000001')), 'ok', 'the same client_msg_id from the other member is their own message');

-- 4. The body (03 §4.8): exactly one of body and quick reply; 1 to chat.max_chars characters after trimming.
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', null, null)), 'invalid_input one_of',
  'neither a body nor a quick reply: invalid_input');
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'Hi', 'boarded')), 'invalid_input one_of',
  'both: invalid_input');
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', E'  \n\t ')), 'invalid_input required',
  'blank after trimming: invalid_input');
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', repeat('é', 1000))), 'ok',
  '1,000 characters (code points) are accepted');
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', repeat('a', 1001))), 'invalid_input max_length',
  '1,001 are refused');
select is((select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', '<script>alert(1)</script>', null, null,
  'select to_jsonb((select body from public.messages order by id desc limit 1))') #>> '{probe}'), '<script>alert(1)</script>',
  'a script tag is stored as plain text (the app renders it inert, PT-XSS)');
select is((select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'Hi' || chr(7) || 'there', null, null,
  'select to_jsonb((select body from public.messages order by id desc limit 1))') #>> '{probe}'), 'Hithere',
  'a control character is cleaned, not refused');
select is((select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'abc' || chr(8238) || 'def', null, null,
  'select to_jsonb((select body from public.messages order by id desc limit 1))') #>> '{probe}'), 'abcdef',
  'a bidirectional override (U+202E) is stripped, so a line cannot display reversed (round 2)');

-- 5. Quick replies (03 §3.15, amended Sat 28 Nov 2026): the code is checked against the sender's side.
select is((select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', null, 'boarded', null,
  'select to_jsonb((select row(kind, body, quick_reply_code)::text from public.messages order by id desc limit 1))') #>> '{probe}'),
  '(quick_reply,boarded,boarded)', 'the passenger''s boarded: kind quick_reply, its code as the body');
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', null, 'on_my_way')), 'ok',
  'the passenger''s on_my_way (the amendment)');
select is(pg_temp.err(pg_temp.send('U-DRV', 'a3500000-0000-4000-8000-000000000001', null, 'at_pickup')), 'ok', 'the driver''s at_pickup');
select is(pg_temp.err(pg_temp.send('U-DRV', 'a3500000-0000-4000-8000-000000000001', null, 'on_my_way')), 'ok', 'the driver''s on_my_way (round 2)');
select is(pg_temp.err(pg_temp.send('U-DRV', 'a3500000-0000-4000-8000-000000000001', null, 'boarded')), 'invalid_input role',
  'boarded is the passenger''s: the driver is refused');
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', null, 'hello')), 'invalid_input one_of',
  'an unknown code is refused');

-- 6. Who may write (03 §1.3 not_found; the block is not observable, decisions log Wed 9 Dec 2026, conflict 2).
select is(pg_temp.err(pg_temp.send('U-UNR', 'a3500000-0000-4000-8000-000000000001', 'Hi')), 'not_found', 'an unrelated member: not_found');
select is(pg_temp.err(pg_temp.send('U-CXL', 'a3500000-0000-4000-8000-000000000001', 'Hi')), 'not_found', 'a member of another thread: not_found');
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-0000000000ff', 'Hi')), 'not_found', 'an unknown thread: not_found');
select is(pg_temp.err(pg_temp.send('U-BLK', 'a3500000-0000-4000-8000-000000000003', 'Hi')), 'not_found', 'T-BLK-05: Cblk, the blocked member: not_found');
select is(pg_temp.err(pg_temp.send('U-DRV', 'a3500000-0000-4000-8000-000000000003', 'Hi')), 'not_found', 'T-BLK-05: Cblk, the blocker: not_found');

-- 7. The read-only window (03 §3.15): Ccx, cancelled an hour ago, is writable one more hour; past read_only_at, or
-- closed by moderation, a thread refuses with invalid_state read_only.
select is(pg_temp.err(pg_temp.send('U-CXL', 'a3500000-0000-4000-8000-000000000002', 'Thanks anyway.')), 'ok',
  'Ccx: writable until cancel + 2 h');
savepoint ro;
update public.conversations set read_only_at = now() - interval '1 second' where id = 'a3500000-0000-4000-8000-000000000001';
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'Late.')), 'invalid_state read_only',
  'past read_only_at: invalid_state read_only');
rollback to savepoint ro;
savepoint mod;
update public.conversations set closed_reason = 'moderation' where id = 'a3500000-0000-4000-8000-000000000001';
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'Hi')), 'invalid_state read_only',
  'closed by moderation: invalid_state read_only (the reason is not named, 08 AZ-9)');
rollback to savepoint mod;
savepoint unblocked;
-- A block made, then lifted, leaves the thread closed: nothing is restored (03 §4.9 unblock_user).
update public.conversations set closed_reason = 'blocked' where id = 'a3500000-0000-4000-8000-000000000001';
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'Hi')), 'invalid_state read_only',
  'a thread a lifted block closed stays read-only');
rollback to savepoint unblocked;

-- 8. A suspended member (03 §3.15 "read-only for them only", §4.8 "a suspended member reads only"; D-Q1 dropped,
-- decisions log Tue 15 Dec 2026): reads the thread and its messages, and cannot write.
savepoint suspended;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '7 days'
  where user_id = pg_temp.uid('U-ACC');
select tests.authenticate_as('U-ACC');
select ok((select count(*) from public.conversations where id = 'a3500000-0000-4000-8000-000000000001') = 1
  and (select count(*) from public.messages where conversation_id = 'a3500000-0000-4000-8000-000000000001') >= 3,
  'suspended U-ACC still reads C1 and its messages');
select pg_catalog.set_config('role', 'postgres', true);
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'Hi')), 'account_inactive suspended',
  'and cannot write: account_inactive (reason suspended)');
select is(pg_temp.err(pg_temp.send('U-DRV', 'a3500000-0000-4000-8000-000000000001', 'Are you there?')), 'ok',
  'the other member may still write to them');
rollback to savepoint suspended;

-- 9. The limits (08 §9.3, §14; 03 §4.8): chat.max_per_minute per conversation per sender, 300 a Beirut day per sender.
savepoint per_minute;
update public.app_settings set value = '2' where key = 'chat.max_per_minute';
select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'One.', null, null, 'select null::jsonb', true);
select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'Two.', null, null, 'select null::jsonb', true);
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'Three.')), 'rate_limited',
  'the third in a minute with chat.max_per_minute = 2: rate_limited');
select is(pg_temp.err(pg_temp.send('U-DRV', 'a3500000-0000-4000-8000-000000000001', 'Mine.')), 'ok', 'the other member has their own count');
select is(pg_temp.err(pg_temp.send('U-CXL', 'a3500000-0000-4000-8000-000000000002', 'Other thread.')), 'ok',
  'another sender in another thread is not counted');
rollback to savepoint per_minute;
savepoint per_day;
update public.app_settings set value = '1000' where key = 'chat.max_per_minute';
do $$
begin
  for i in 1..300 loop
    perform pg_temp.send('U-DRV', 'a3500000-0000-4000-8000-000000000001', 'Line ' || i, null, null, 'select null::jsonb', true);
  end loop;
end;
$$;
select is((select count(*)::int from public.messages where sender_id = pg_temp.uid('U-DRV') and body like 'Line %'), 300,
  '300 lines in a day are taken');
select is(pg_temp.err(pg_temp.send('U-DRV', 'a3500000-0000-4000-8000-000000000002', 'One more.')), 'rate_limited',
  'the 301st, even in another thread: rate_limited (per sender, 08 §9.3)');
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'Mine.')), 'ok',
  'the other member''s day is their own');
rollback to savepoint per_day;

-- 9b. The daily cap is the setting limits.messages_per_day (08 §14.2; B47), not a number in the function.
savepoint per_day_setting;
update public.app_settings set value = '1' where key = 'limits.messages_per_day';
select pg_temp.send('U-DRV', 'a3500000-0000-4000-8000-000000000001', 'Only one.', null, null, 'select null::jsonb', true);
select is(pg_temp.err(pg_temp.send('U-DRV', 'a3500000-0000-4000-8000-000000000001', 'No more.')), 'rate_limited',
  'the second of a day with limits.messages_per_day = 1: rate_limited');
rollback to savepoint per_day_setting;

-- 10. No client writes the tables directly (DM-1), and the inputs never reach an error message (08 §15.2).
select ok(tests.no_write_privilege('public.messages') and tests.no_write_privilege('public.conversations'),
  'no client DML on messages or conversations');
select is((select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', repeat('secretword ', 100)) ->> 'message'),
  'invalid_input', 'a refused body is not echoed in the error');
select ok(position('secretword' in (pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', repeat('secretword ', 100)))::text) = 0,
  'nor in its detail');

select * from finish();
rollback;
