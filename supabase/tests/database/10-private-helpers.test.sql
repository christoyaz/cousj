-- B11 part b (design 02 §6.13.1, §6.13.2, §6.11.8; 03 §1.2, §1.4, §1.6, §1.7, §1.8; 06 §9.9, §9.10, §11;
-- 08 §14): the shape of private.idempotency_keys and private.rate_limit_counters, the 03 §1 helpers
-- (assert_active_member, assert_not_deleted, assert_driver, idem_begin, idem_finish, emit, setting, lock_key,
-- feature, rl_hit), the 03 §1.6 rows of app_settings with their visibility (02 §6.11.8) and the settings
-- registry's cross-key rules (03 §1.6, DL-16). Who may execute each helper and who reads the two tables is
-- the generated matrix (supabase/tests/rpc/private-helpers.test.sql, supabase/tests/rls/private.*.test.sql).
-- Fictitious people only (the personas of 08 §7.1); everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(129);
set local search_path = "$user", public, extensions;

-- name type [not null] [default …], in column order.
create function pg_temp.columns_of(p_table regclass) returns text[]
language sql stable as $$
  select array_agg(
    a.attname || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod)
      || case when a.attnotnull then ' not null' else '' end
      || coalesce(' default ' || pg_catalog.pg_get_expr(d.adbin, d.adrelid), '')
    order by a.attnum)
  from pg_catalog.pg_attribute as a
  left join pg_catalog.pg_attrdef as d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped
$$;

-- What a statement raises, as {state, message, detail (parsed), hint}; {"state": "none"} when it raises nothing.
-- It runs in its own subtransaction, so whatever the statement wrote is rolled back when it raises.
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

-- A persona's account id.
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- ---------------------------------------------------------------------------------------------------------
-- The two tables, exactly as 02 §6.13.1 and §6.13.2 name them.
select is(pg_temp.columns_of('private.idempotency_keys'), array[
  'user_id uuid not null', 'key uuid not null', 'rpc text not null', 'args_hash text not null', 'response jsonb',
  'created_at timestamp with time zone not null default now()'],
  'idempotency_keys has the columns of 02 §6.13.1');
select is(pg_temp.columns_of('private.rate_limit_counters'), array[
  'action text not null', 'subject text not null', 'window_start timestamp with time zone not null',
  'hits integer not null default 0'],
  'rate_limit_counters has the columns of 02 §6.13.2');
select col_is_pk('private', 'idempotency_keys', array['user_id', 'key'], 'idempotency_keys: PK (user_id, key)');
select col_is_pk('private', 'rate_limit_counters', array['action', 'subject', 'window_start'],
  'rate_limit_counters: PK (action, subject, window_start), the key private.rl_hit upserts on');
select is((select c.relrowsecurity from pg_catalog.pg_class as c where c.oid = 'private.idempotency_keys'::regclass),
  true, 'idempotency_keys has RLS on');
select is((select c.relrowsecurity from pg_catalog.pg_class as c where c.oid = 'private.rate_limit_counters'::regclass),
  true, 'rate_limit_counters has RLS on');
select is((select count(*)::int from pg_catalog.pg_policy as p
   where p.polrelid in ('private.idempotency_keys'::regclass, 'private.rate_limit_counters'::regclass)),
  0, 'the two private tables have no policy (system only, 08 §7)');

-- ---------------------------------------------------------------------------------------------------------
-- The helpers' template (03 §1.1, 02 §5.1): in private, search_path = '', and SECURITY DEFINER for every one
-- that reads or writes a table (lock_key reads none: a plain function; emit, a stub until B13a, writes the
-- inbox and the outbox since B13a).
select is(
  (select array_agg(p.oid::regprocedure::text order by 1) from pg_catalog.pg_proc as p
   where p.pronamespace = 'private'::regnamespace
     and p.proname in ('assert_active_member', 'assert_not_deleted', 'assert_driver', 'idem_begin', 'idem_finish',
       'emit', 'setting', 'lock_key', 'feature', 'rl_hit')),
  array['private.assert_active_member(uuid)', 'private.assert_driver(uuid)', 'private.assert_not_deleted(uuid)',
    'private.emit(text,uuid,jsonb,text,timestamp with time zone,text)', 'private.feature(text)',
    'private.idem_begin(uuid,text,uuid,jsonb)', 'private.idem_finish(uuid,uuid,jsonb)', 'private.lock_key(text,uuid)',
    'private.rl_hit(text,text,integer,interval)', 'private.setting(text)'],
  'the 03 §1 helpers exist once each, with the signatures of 03 §1.2, §1.4, §1.6, §1.7, §1.8 and 08 §14');
select is(
  (select count(*)::int from pg_catalog.pg_proc as p
   where p.pronamespace = 'private'::regnamespace
     and p.proname in ('assert_active_member', 'assert_not_deleted', 'assert_driver', 'idem_begin', 'idem_finish',
       'emit', 'setting', 'lock_key', 'feature', 'rl_hit', 'check_settings_registry')
     and not coalesce(p.proconfig @> array['search_path=""'], false)),
  0, 'every new helper has search_path = ''''');
select is(
  (select array_agg(p.proname::text order by 1) from pg_catalog.pg_proc as p
   where p.pronamespace = 'private'::regnamespace and p.prosecdef
     and p.proname in ('assert_active_member', 'assert_not_deleted', 'assert_driver', 'idem_begin', 'idem_finish',
       'emit', 'setting', 'lock_key', 'feature', 'rl_hit')),
  array['assert_active_member', 'assert_driver', 'assert_not_deleted', 'emit', 'feature', 'idem_begin', 'idem_finish',
    'rl_hit', 'setting'],
  'the helpers that read or write a table are SECURITY DEFINER (02 §5.1)');

-- ---------------------------------------------------------------------------------------------------------
-- 03 §1.2 assert_active_member: onboarded (02 §5.2: onboarded_at holds the 18+ attestation and the current
-- charter and privacy notice), not deleting, no active suspension or ban.
select is(pg_temp.error_of(format('select private.assert_active_member(%L)', pg_temp.uid('U-DRV'))) ->> 'state',
  'none', 'assert_active_member: an active, onboarded member passes');
select is(pg_temp.error_of(format('select private.assert_active_member(%L)', pg_temp.uid('MOD'))) ->> 'state',
  'none', 'assert_active_member: a moderator passes like any member (no role is required)');
select is(pg_temp.error_of(format('select private.assert_active_member(%L)', pg_temp.uid('U-NEW'))),
  '{"state": "PT403", "message": "account_inactive", "detail": {"reason": "onboarding_incomplete"}, "hint": "errors.account_inactive"}'::jsonb,
  'assert_active_member: a member who has not onboarded gets account_inactive (onboarding_incomplete)');
select is(pg_temp.error_of(format('select private.assert_active_member(%L)', pg_temp.uid('U-SUS'))),
  '{"state": "PT403", "message": "account_inactive", "detail": {"reason": "suspended"}, "hint": "errors.account_inactive"}'::jsonb,
  'assert_active_member: a suspended member gets account_inactive (suspended)');
select is(pg_temp.error_of(format('select private.assert_active_member(%L)', pg_temp.uid('U-BAN'))),
  '{"state": "PT403", "message": "account_inactive", "detail": {"reason": "banned"}, "hint": "errors.account_inactive"}'::jsonb,
  'assert_active_member: a banned member gets account_inactive (banned)');
select is(pg_temp.error_of(format('select private.assert_active_member(%L)', gen_random_uuid())),
  '{"state": "PT403", "message": "account_inactive", "detail": {"reason": "deleting"}, "hint": "errors.account_inactive"}'::jsonb,
  'assert_active_member: an id with no profile (a deleted account) gets account_inactive (deleting)');

-- A suspension that has ended no longer counts (02 §5.2), the suspension's own test.
savepoint suspension_over;
update public.profile_private set suspended_until = now() - interval '1 minute' where user_id = pg_temp.uid('U-SUS');
select is(pg_temp.error_of(format('select private.assert_active_member(%L)', pg_temp.uid('U-SUS'))) ->> 'state',
  'none', 'assert_active_member: a member whose suspension has ended passes');
rollback to savepoint suspension_over;

-- A member being deleted (03 §3.18 step 3: every RPC then refuses the member), and a suspended member who
-- has started a deletion: deleting wins.
savepoint deleting;
update public.profile_private set account_status = 'deleting', deletion_requested_at = now()
  where user_id = pg_temp.uid('U-ACC');
update public.profile_private set account_status = 'deleting', suspended_until = null, deletion_requested_at = now()
  where user_id = pg_temp.uid('U-SUS');
select is(pg_temp.error_of(format('select private.assert_active_member(%L)', pg_temp.uid('U-ACC'))) -> 'detail',
  '{"reason": "deleting"}'::jsonb, 'assert_active_member: a member being deleted gets account_inactive (deleting)');
select is(pg_temp.error_of(format('select private.assert_not_deleted(%L)', pg_temp.uid('U-ACC'))),
  '{"state": "PT403", "message": "account_inactive", "detail": {"reason": "deleting"}, "hint": "errors.account_inactive"}'::jsonb,
  'assert_not_deleted: a member being deleted gets account_inactive (deleting)');
select is(pg_temp.error_of(format('select private.assert_not_deleted(%L)', pg_temp.uid('U-SUS'))) -> 'detail',
  '{"reason": "deleting"}'::jsonb, 'assert_not_deleted: deleting wins over a past suspension');
rollback to savepoint deleting;

-- A member whose charter acceptance was cleared by a re-acceptance publish (02 §5.2: onboarded_at is cleared).
savepoint reaccept;
update public.profile_private set onboarded_at = null where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.error_of(format('select private.assert_active_member(%L)', pg_temp.uid('U-ACC'))) -> 'detail',
  '{"reason": "onboarding_incomplete"}'::jsonb,
  'assert_active_member: a member who must accept a new charter version gets onboarding_incomplete');
rollback to savepoint reaccept;

-- 03 §1.2 assert_not_deleted: a suspended or banned member passes (the privacy centre, export, deletion,
-- contests, trip-day calls), and so does one who has not onboarded (it raises only `deleting`).
select is(pg_temp.error_of(format('select private.assert_not_deleted(%L)', pg_temp.uid('U-SUS'))) ->> 'state',
  'none', 'assert_not_deleted: a suspended member passes');
select is(pg_temp.error_of(format('select private.assert_not_deleted(%L)', pg_temp.uid('U-BAN'))) ->> 'state',
  'none', 'assert_not_deleted: a banned member passes');
select is(pg_temp.error_of(format('select private.assert_not_deleted(%L)', pg_temp.uid('U-NEW'))) ->> 'state',
  'none', 'assert_not_deleted: a member who has not onboarded passes (only deleting is refused)');
select is(pg_temp.error_of(format('select private.assert_not_deleted(%L)', pg_temp.uid('U-DRV'))) ->> 'state',
  'none', 'assert_not_deleted: an active member passes');
select is(pg_temp.error_of(format('select private.assert_not_deleted(%L)', gen_random_uuid())) -> 'detail',
  '{"reason": "deleting"}'::jsonb, 'assert_not_deleted: an id with no profile gets account_inactive (deleting)');

-- 03 §1.2 assert_driver: an active member with a current licence-and-insurance attestation (02 §5.2 can_drive).
select is(pg_temp.error_of(format('select private.assert_driver(%L)', pg_temp.uid('U-DRV'))) ->> 'state',
  'none', 'assert_driver: an active member with a current licence-and-insurance attestation passes');
select is(pg_temp.error_of(format('select private.assert_driver(%L)', pg_temp.uid('U-ACC'))),
  '{"state": "PT403", "message": "driver_attestation_required", "detail": null, "hint": "errors.driver_attestation_required"}'::jsonb,
  'assert_driver: an active member without the attestation gets driver_attestation_required');
select is(pg_temp.error_of(format('select private.assert_driver(%L)', pg_temp.uid('U-NEW'))) -> 'detail',
  '{"reason": "onboarding_incomplete"}'::jsonb,
  'assert_driver: the active-member check comes first (account_inactive before the attestation)');
savepoint driver_suspended;
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
  where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.error_of(format('select private.assert_driver(%L)', pg_temp.uid('U-DRV'))) -> 'detail',
  '{"reason": "suspended"}'::jsonb, 'assert_driver: a suspended driver gets account_inactive (suspended)');
rollback to savepoint driver_suspended;
savepoint licence_expired;
update public.attestations set valid_until = now() - interval '1 second'
  where user_id = pg_temp.uid('U-DRV') and kind = 'driver_licence_insurance';
select is(pg_temp.error_of(format('select private.assert_driver(%L)', pg_temp.uid('U-DRV'))) ->> 'message',
  'driver_attestation_required', 'assert_driver: an expired attestation no longer counts');
rollback to savepoint licence_expired;
savepoint licence_withdrawn;
update public.attestations set withdrawn_at = now()
  where user_id = pg_temp.uid('U-DRV') and kind = 'driver_licence_insurance';
select is(pg_temp.error_of(format('select private.assert_driver(%L)', pg_temp.uid('U-DRV'))) ->> 'message',
  'driver_attestation_required', 'assert_driver: a withdrawn attestation no longer counts');
rollback to savepoint licence_withdrawn;
savepoint licence_open;
update public.attestations set valid_until = null
  where user_id = pg_temp.uid('U-DRV') and kind = 'driver_licence_insurance';
select is(pg_temp.error_of(format('select private.assert_driver(%L)', pg_temp.uid('U-DRV'))) ->> 'state',
  'none', 'assert_driver: an attestation with no end date counts');
rollback to savepoint licence_open;

-- ---------------------------------------------------------------------------------------------------------
-- 03 §1.4 idem_begin / idem_finish.
select is(private.idem_begin(pg_temp.uid('U-ACC'), 'accept_ride_request', 'a1000000-0000-4000-8000-000000000001',
    '{"p_request_id": "r1", "p_ack_late_risk": false}'),
  null::jsonb, 'idem_begin: a new key returns null (run the work)');
select is(
  (select array[k.rpc, k.args_hash, coalesce(k.response::text, 'null')] from private.idempotency_keys as k
   where k.user_id = pg_temp.uid('U-ACC') and k.key = 'a1000000-0000-4000-8000-000000000001'),
  array['accept_ride_request',
    encode(extensions.digest('{"p_request_id": "r1", "p_ack_late_risk": false}'::jsonb::text, 'sha256'), 'hex'), 'null'],
  'idem_begin: the key row holds the rpc and the sha256 of the canonical arguments, no response yet');
select is(private.idem_finish(pg_temp.uid('U-ACC'), 'a1000000-0000-4000-8000-000000000001', '{"booking_id": "b1"}'),
  '{"booking_id": "b1"}'::jsonb, 'idem_finish: returns the response it stores');
select is(
  (select k.response from private.idempotency_keys as k
   where k.user_id = pg_temp.uid('U-ACC') and k.key = 'a1000000-0000-4000-8000-000000000001'),
  '{"booking_id": "b1"}'::jsonb, 'idem_finish: the response is stored on the key row');
select is(private.idem_begin(pg_temp.uid('U-ACC'), 'accept_ride_request', 'a1000000-0000-4000-8000-000000000001',
    '{"p_ack_late_risk": false, "p_request_id": "r1"}'),
  '{"booking_id": "b1"}'::jsonb,
  'idem_begin: the same key and arguments (any key order) replay the stored response');
select is(pg_temp.error_of(format('select private.idem_begin(%L, %L, %L, %L)', pg_temp.uid('U-ACC'),
    'accept_ride_request', 'a1000000-0000-4000-8000-000000000001', '{"p_request_id": "r2", "p_ack_late_risk": false}')),
  '{"state": "PT422", "message": "idempotency_key_reused", "detail": {"rpc": "accept_ride_request"}, "hint": "errors.idempotency_key_reused"}'::jsonb,
  'idem_begin: the same key with other arguments gets idempotency_key_reused (422)');
select is(pg_temp.error_of(format('select private.idem_begin(%L, %L, %L, %L)', pg_temp.uid('U-ACC'),
    'cancel_booking', 'a1000000-0000-4000-8000-000000000001', '{"p_request_id": "r1", "p_ack_late_risk": false}')) ->> 'message',
  'idempotency_key_reused', 'idem_begin: the same key for another rpc gets idempotency_key_reused');
select is(private.idem_begin(pg_temp.uid('U-REQ'), 'accept_ride_request', 'a1000000-0000-4000-8000-000000000001',
    '{"p_request_id": "r1", "p_ack_late_risk": false}'),
  null::jsonb, 'idem_begin: keys are per member (another member''s same key is new)');
select is(private.idem_begin(pg_temp.uid('U-ACC'), 'accept_ride_request', null, '{"p_request_id": "r1"}'),
  null::jsonb, 'idem_begin: a null key (no p_client_request_id) returns null');
select is(private.idem_finish(pg_temp.uid('U-ACC'), null, '{"ok": true}'), '{"ok": true}'::jsonb,
  'idem_finish: a null key returns the response and stores nothing');
select is((select count(*)::int from private.idempotency_keys as k where k.user_id = pg_temp.uid('U-ACC')),
  1, 'a null key writes no key row');
select is(pg_temp.error_of(format('select private.idem_begin(%L, %L, %L, %L)', pg_temp.uid('U-REQ'),
    'accept_ride_request', 'a1000000-0000-4000-8000-000000000001', '{"p_request_id": "r1", "p_ack_late_risk": false}')),
  '{"state": "PT409", "message": "invalid_state", "detail": {"rpc": "accept_ride_request", "state": "unfinished"}, "hint": "errors.invalid_state"}'::jsonb,
  'idem_begin: a key whose first call stored no response is refused (invalid_state), never run twice');
-- A call that raises rolls its key back too (03 §1.4), so the retry with the same key runs again.
create function pg_temp.begin_then_fail(p_uid uuid, p_rpc text, p_key uuid, p_args jsonb) returns void
language plpgsql as $$
begin
  perform private.idem_begin(p_uid, p_rpc, p_key, p_args);
  perform 1 / 0;
end;
$$;
select is(pg_temp.error_of(format('select pg_temp.begin_then_fail(%L, %L, %L, %L)',
    pg_temp.uid('U-INV'), 'cancel_booking', 'a1000000-0000-4000-8000-000000000002', '{"p_booking_id": "b9"}')) ->> 'state',
  '22012', 'a call that raises after idem_begin');
select is(private.idem_begin(pg_temp.uid('U-INV'), 'cancel_booking', 'a1000000-0000-4000-8000-000000000002',
    '{"p_booking_id": "b9"}'),
  null::jsonb, 'idem_begin: after a call that raised, the same key runs again (the key rolled back with it)');

-- ---------------------------------------------------------------------------------------------------------
-- 03 §1.7 emit: a stub until B13a, which completes it (13-push-outbox.test.sql proves what it writes). It takes
-- the signature of §1.7 and returns nothing; since B13a the event is one of 03 §3.20's catalogue
-- (booking.accepted, the stub's example, is not one: the passenger's event is request.accepted).
select is(pg_temp.error_of(format('select private.emit(%L, %L, %L, %L)', 'request.accepted', pg_temp.uid('U-ACC'),
    '{"trip_id": "t1"}', 'request.accepted:b1')) ->> 'state',
  'none', 'emit: the stub accepts the 03 §1.7 arguments (not_before defaults to now())');
select is(pg_temp.error_of(format('select private.emit(%L, %L, %L, %L, %L)', 'reminder.t15', pg_temp.uid('U-ACC'),
    '{}', 'reminder.t15:b1', now() + interval '1 hour')) ->> 'state',
  'none', 'emit: the stub accepts a not_before');
select is((select p.prorettype::regtype::text from pg_catalog.pg_proc as p where p.oid = 'private.emit(text,uuid,jsonb,text,timestamptz,text)'::regprocedure),
  'void', 'emit returns void');

-- ---------------------------------------------------------------------------------------------------------
-- 03 §1.6 setting: the stored value; an unknown key is a programming error, never a silent null.
select is(private.setting('trip.publish_min_lead'), '30'::jsonb, 'setting: trip.publish_min_lead is 30 (minutes)');
select is(private.setting('request.expiry_before_departure'), '15'::jsonb,
  'setting: request.expiry_before_departure is 15 (minutes)');
select is(private.setting('auth.provider'), '"keycloak"'::jsonb, 'setting: reads a public row as well');
select is(pg_temp.error_of('select private.setting(''no.such_key'')') - 'detail' - 'hint',
  '{"state": "XX000", "message": "setting_missing"}'::jsonb, 'setting: an unknown key raises setting_missing');

-- 03 §1.2 feature: true only when features.<name> is true; every flag is false until its step ships.
select is(
  (select array_agg(s.key order by s.key) from public.app_settings as s where s.key like 'features.%'),
  array['features.admin_stats', 'features.group_chat', 'features.impact', 'features.instant_booking', 'features.live_location', 'features.live_traffic', 'features.notification_preferences',
    'features.offline_card', 'features.photos', 'features.place_search', 'features.pricing', 'features.ratings', 'features.saved_searches',
    'features.urgence', 'features.vehicles', 'features.wallet'],
  'the 16 features.* rows of 03 §1.6 exist');
select is(
  (select count(*)::int from public.app_settings as s
   where s.key like 'features.%' and s.key <> 'features.live_location'
     and (s.value <> 'false'::jsonb or s.editable <> (s.key in ('features.admin_stats', 'features.impact', 'features.live_traffic',
       'features.notification_preferences', 'features.offline_card', 'features.photos', 'features.place_search', 'features.pricing', 'features.ratings', 'features.saved_searches', 'features.urgence', 'features.vehicles')) or s.visibility <> 'member'
     or s.value_schema <> '{"type": "boolean"}'::jsonb)),
  0, 'every features.* row but live_location is false, a boolean and member-visible, and only a built extra is editable (06 §9.10)');
select is(private.feature('wallet'), false, 'feature: wallet is off');
select is(private.feature('live_location'), true, 'feature: live_location is on since B38a (03 §1.6; 74-live-switch-on)');
select is(private.feature('no_such_feature'), false, 'feature: an unknown flag is off (fails closed)');
select is(private.feature(null), false, 'feature: a null name is off');
savepoint flag_on;
update public.app_settings set value = 'true' where key = 'features.ratings';
select is(private.feature('ratings'), true, 'feature: a flag set to true is on');
rollback to savepoint flag_on;

-- ---------------------------------------------------------------------------------------------------------
-- 03 §1.8 lock_key: a stable bigint per (kind, id), for pg_advisory_xact_lock.
select is(private.lock_key('user', 'a2000000-0000-4000-8000-000000000001'),
  -1583392514147803469::bigint, 'lock_key: a fixed kind and id give a fixed key (pinned, the same on every server and version)');
select isnt(private.lock_key('user', 'a2000000-0000-4000-8000-000000000001'),
  private.lock_key('user', 'a2000000-0000-4000-8000-000000000002'), 'lock_key: another id gives another key');
select isnt(private.lock_key('user', 'a2000000-0000-4000-8000-000000000001'),
  private.lock_key('trip', 'a2000000-0000-4000-8000-000000000001'), 'lock_key: another kind gives another key');
select is(private.lock_key('user', 'a2000000-0000-4000-8000-000000000001'),
  ('x' || left(md5('user:a2000000-0000-4000-8000-000000000001'), 16))::bit(64)::bigint,
  'lock_key: the first 64 bits of md5(kind:id), the same on every server and version');
select is((select p.provolatile::text from pg_catalog.pg_proc as p where p.oid = 'private.lock_key(text,uuid)'::regprocedure),
  'i', 'lock_key is immutable');
-- Whether this session holds the transaction advisory lock of a bigint key (pg_locks splits it in two oids).
create function pg_temp.holds_lock(p_key bigint) returns boolean
language sql volatile as $$
  select exists (select from pg_catalog.pg_locks as l
    where l.locktype = 'advisory' and l.pid = pg_catalog.pg_backend_pid() and l.objsubid = 1 and l.granted
      and ((l.classid::bigint << 32) | l.objid::bigint) = p_key)
$$;
savepoint lock_taken;
select is(pg_temp.holds_lock(private.lock_key('user', 'a2000000-0000-4000-8000-000000000001')), false,
  'lock_key: no lock is held on the key before it is taken');
select pg_advisory_xact_lock(private.lock_key('user', 'a2000000-0000-4000-8000-000000000001'));
select is(pg_temp.holds_lock(private.lock_key('user', 'a2000000-0000-4000-8000-000000000001')), true,
  'lock_key: its value takes a transaction advisory lock this session holds on that key (03 §1.8 level 4)');
rollback to savepoint lock_taken;
select is(pg_temp.error_of('select private.lock_key(''user'', null)') - 'detail',
  '{"state": "XX000", "message": "lock_key_null", "hint": null}'::jsonb,
  'lock_key: a null id raises (never a null key, which would take no lock: fails closed)');
select is(pg_temp.error_of('select private.lock_key(null, ''a2000000-0000-4000-8000-000000000001'')') - 'detail',
  '{"state": "XX000", "message": "lock_key_null", "hint": null}'::jsonb, 'lock_key: a null kind raises');

-- ---------------------------------------------------------------------------------------------------------
-- 08 §14 rl_hit(action, subject, limit, window): fixed-window counters; above the limit, rate_limited (429)
-- with {limit, retry_after_s}; the refused call changes nothing.
select is(private.rl_hit('search_trips', 'subject-1', 2, interval '1 minute'), 1, 'rl_hit: the first hit returns 1');
select is(private.rl_hit('search_trips', 'subject-1', 2, interval '1 minute'), 2, 'rl_hit: the second hit returns 2 (at the limit)');
select is(pg_temp.error_of('select private.rl_hit(''search_trips'', ''subject-1'', 2, interval ''1 minute'')') - 'detail',
  '{"state": "PT429", "message": "rate_limited", "hint": "errors.rate_limited"}'::jsonb,
  'rl_hit: the hit above the limit gets rate_limited (429)');
select is(
  (select array(select jsonb_object_keys(pg_temp.error_of(
     'select private.rl_hit(''search_trips'', ''subject-1'', 2, interval ''1 minute'')') -> 'detail') order by 1)),
  array['limit', 'retry_after_s'], 'rl_hit: the detail is {limit, retry_after_s} (03 §1.3)');
select is(
  pg_temp.error_of('select private.rl_hit(''search_trips'', ''subject-1'', 2, interval ''1 minute'')') #>> '{detail,limit}',
  '2', 'rl_hit: detail.limit is the limit');
select ok(
  (pg_temp.error_of('select private.rl_hit(''search_trips'', ''subject-1'', 2, interval ''1 minute'')') #>> '{detail,retry_after_s}')::int
    between 1 and 60,
  'rl_hit: detail.retry_after_s is the seconds left in the window (1 to 60 for a minute)');
select is(
  (select c.hits from private.rate_limit_counters as c where c.action = 'search_trips@60' and c.subject = 'subject-1'),
  2, 'rl_hit: a refused hit is not counted (it rolls back with its call)');
select is(
  (select c.window_start from private.rate_limit_counters as c where c.action = 'search_trips@60' and c.subject = 'subject-1'),
  date_trunc('minute', now()), 'rl_hit: the window starts on its fixed boundary (whole minutes for a minute)');
select is(private.rl_hit('search_trips', 'subject-2', 2, interval '1 minute'), 1, 'rl_hit: another subject has its own counter');
select is(private.rl_hit('send_message', 'subject-1', 2, interval '1 minute'), 1, 'rl_hit: another action has its own counter');
-- Cross-check (B11b): 08 §14.2 gives one action two limits (search_trips: 60 per 10 min and 400 per day), so the
-- stored action is the action and its window length in seconds, one counter per (action, window).
select is(
  (select array_agg(c.action order by c.action) from private.rate_limit_counters as c where c.subject = 'subject-1'),
  array['search_trips@60', 'send_message@60'],
  'rl_hit: the stored action is <action>@<window seconds> (one counter per limit of an action, 08 §14.2)');
-- 03 §1.5: "today" is a Beirut day. A window of whole days starts at Beirut midnight, whatever the session zone.
savepoint day_window;
set local timezone = 'America/New_York';
select is(private.rl_hit('limits.trips_per_day', 'subject-1', 1, interval '1 day'), 1, 'rl_hit: a one-day window');
select is(
  (select c.window_start from private.rate_limit_counters as c where c.action = 'limits.trips_per_day@86400'),
  ((now() at time zone 'Asia/Beirut')::date)::timestamp at time zone 'Asia/Beirut',
  'rl_hit: a day window starts at Beirut midnight (03 §1.5), never UTC or the session time zone');
select is(
  (pg_temp.error_of('select private.rl_hit(''limits.trips_per_day'', ''subject-1'', 1, interval ''1 day'')')
     #>> '{detail,retry_after_s}')::int,
  ceil(extract(epoch from ((((now() at time zone 'Asia/Beirut')::date + 1)::timestamp at time zone 'Asia/Beirut') - now())))::int,
  'rl_hit: retry_after_s of a day window points at the next Beirut midnight');
select is(private.rl_hit('limits.contests_per_week', 'subject-1', 5, interval '7 days'), 1, 'rl_hit: a seven-day window');
select is(
  (select c.window_start at time zone 'Asia/Beirut' from private.rate_limit_counters as c
   where c.action = 'limits.contests_per_week@604800'),
  (date '1970-01-01' + ((now() at time zone 'Asia/Beirut')::date - date '1970-01-01') / 7 * 7)::timestamp,
  'rl_hit: a window of whole days starts at a Beirut midnight, the days counted from 1 Jan 1970');
rollback to savepoint day_window;
-- Cross-check (B11b): the two limits of one action count apart even when their windows start at the same
-- instant, as a 10-minute window and the day window do from 00:00 to 00:10 Beirut. An epoch-aligned window of e
-- seconds, e the epoch of today's Beirut midnight, starts exactly at that midnight, whatever the hour now.
select extract(epoch from ((now() at time zone 'Asia/Beirut')::date)::timestamp at time zone 'Asia/Beirut')::bigint
  as beirut_midnight_s \gset
select is(private.rl_hit('search_trips', 'subject-4', 400, interval '1 day'), 1, 'rl_hit: the first hit on the day limit');
select is(private.rl_hit('search_trips', 'subject-4', 60, make_interval(secs => :beirut_midnight_s)), 1,
  'rl_hit: a shorter window of the same action that starts at the same Beirut midnight has its own counter');
select is(private.rl_hit('search_trips', 'subject-4', 400, interval '1 day'), 2,
  'rl_hit: the day counter counts only its own hits');
select is(
  (select count(distinct c.window_start)::int || ' start, ' || count(*)::int || ' rows'
   from private.rate_limit_counters as c where c.subject = 'subject-4'),
  '1 start, 2 rows', 'rl_hit: the two counters share a window start but not a row');
select is(pg_temp.error_of('select private.rl_hit(''search_trips'', ''subject-3'', 0, interval ''1 minute'')') ->> 'message',
  'rate_limited', 'rl_hit: a limit of 0 refuses the first hit');
select is(pg_temp.error_of('select private.rl_hit(''search_trips'', ''subject-3'', 5, interval ''0 seconds'')') -> 'detail',
  '{"field": "p_window", "rule": "positive"}'::jsonb, 'rl_hit: a window that is not positive is invalid_input');
select is(pg_temp.error_of('select private.rl_hit(''search_trips'', ''subject-3'', null, interval ''1 minute'')') -> 'detail',
  '{"field": "p_limit", "rule": "required"}'::jsonb, 'rl_hit: a null limit is invalid_input (never unlimited)');
-- Final review (B11b): the stored action is <action>@<window seconds>, enforced by a CHECK (02 §6.13.2), so the
-- counter purge (B43) can read the window as the whole seconds after the one '@'.
select is(
  (select pg_catalog.pg_get_constraintdef(c.oid) from pg_catalog.pg_constraint as c
   where c.conrelid = 'private.rate_limit_counters'::regclass and c.conname = 'rate_limit_counters_action_chk'),
  'CHECK ((action ~ ''^[a-z][a-z0-9_.]*@[1-9][0-9]*$''::text))',
  'rate_limit_counters_action_chk: the action is <action>@<window seconds> (02 §6.13.2)');
select is(pg_temp.error_of('insert into private.rate_limit_counters (action, subject, window_start) values (''search_trips'', ''subject-5'', now())') ->> 'state',
  '23514', 'rate_limit_counters: a bare action with no @<seconds> is refused');
select is(pg_temp.error_of('insert into private.rate_limit_counters (action, subject, window_start) values (''search_trips@60@60'', ''subject-5'', now())') ->> 'state',
  '23514', 'rate_limit_counters: an action with two @ is refused');
select is(pg_temp.error_of('insert into private.rate_limit_counters (action, subject, window_start) values (''search_trips@sixty'', ''subject-5'', now())') ->> 'state',
  '23514', 'rate_limit_counters: a window that is not whole seconds in digits is refused');
select is(pg_temp.error_of('insert into private.rate_limit_counters (action, subject, window_start) values (''search_trips@600'', ''subject-5'', now())') ->> 'state',
  'none', 'rate_limit_counters: <action>@<window seconds> is accepted');
select is(pg_temp.error_of('select private.rl_hit(''search_trips'', ''subject-5'', 5, interval ''1.5 seconds'')') -> 'detail',
  '{"field": "p_window", "rule": "whole_seconds"}'::jsonb, 'rl_hit: a window that is not whole seconds is invalid_input');

-- ---------------------------------------------------------------------------------------------------------
-- 03 §1.6 rows of app_settings, with the visibility of 02 §6.11.8 (B03b has the public rows).
select is(
  (select array_agg(s.key order by s.key) from public.app_settings as s
   where s.visibility = 'member' and s.key not like 'fixture.%'),
  array['cancel.driver_late_before', 'cancel.driver_reason_max_chars', 'cancel.grace_after_accept_min',
    'cancel.passenger_late_before', 'cancel.passenger_late_fee_pct', 'chat.max_chars', 'contest.window',
    'features.admin_stats', 'features.group_chat', 'features.impact', 'features.instant_booking', 'features.live_location',
    'features.live_traffic', 'features.notification_preferences', 'features.offline_card', 'features.photos', 'features.place_search', 'features.pricing', 'features.ratings', 'features.saved_searches',
    'features.urgence', 'features.vehicles', 'features.wallet', 'late.full_refund_after_s', 'late.grace_s',
    'late.half_refund_pct', 'late.reevaluate_window', 'noshow.absent_after_pickup', 'noshow.driver_report_after_pickup',
    'profile', 'ratings.min_for_average', 'ratings.prompt_after_arrival', 'ratings.window', 'request.note_max_chars',
    'trip.publish_horizon', 'urgence.numbers', 'wallet.enabled', 'wallet.legal.max_balance_minor', 'wallet.legal.max_inflow_month_minor',
    'wallet.max_balance_minor', 'wallet.max_inflow_month_minor', 'wallet.topup_min_minor', 'wallet.topup_presets_minor',
    'wallet.withdraw_min_minor'],
  'the member rows are exactly 02 §6.11.8''s list (features.*, profile, the member-facing rules, the wallet limits)');
select is(
  (select array_agg(s.key order by s.key) from public.app_settings as s
   where s.visibility = 'staff' and s.key not like 'fixture.%'),
  array['arrival.client_ts_trust_s', 'arrival.dwell_max_s', 'arrival.too_early_floor_s', 'arrival.too_early_leg_factor',
    'chat.max_per_minute', 'chat.purge_after_trip',
    'chat.read_only_after_cancel', 'chat.read_only_after_trip', 'eta.long_leg_slice_s', 'eta.tod_factors',
    'invite.max_created_per_day', 'invite.max_detour_growth_s', 'invite.max_pending_per_passenger',
    'invite.max_pending_per_trip', 'limits.blocks_per_day',
    'limits.consents_per_day', 'limits.contests_per_week', 'limits.exports_per_day', 'limits.live_starts_per_trip', 'limits.messages_per_day', 'limits.pin_search_per_10min', 'limits.pin_search_per_day',
    'limits.price_breakdowns_per_10min', 'limits.price_previews_per_10min', 'limits.price_reads_per_10min',
    'limits.push_tokens_per_day', 'limits.quotes_per_min',
    'limits.reports_per_day',
    'limits.search_flag_per_day', 'limits.search_per_10min', 'limits.search_per_day', 'limits.trip_edits_per_day', 'limits.trips_per_day',
    'limits.uploads_per_day', 'limits.vehicle_saves_per_day', 'match.corridor_radius_m', 'match.detour_bucket_s',
    'match.max_detour_s', 'match.max_results', 'match.refine_top_n', 'match.time_window_min', 'moderation.ban_requires_admin',
    'moderation.denylist', 'moderation.involved_report_days', 'moderation.involved_ride_days', 'moderation.suspend_days',
    'notify.max_attempts', 'notify.quiet_hours', 'pin.max_created_per_day',
    'pin.max_open_per_passenger', 'pin.nearby_places_radius_m',
    'release.t1_window', 'release.t2_window', 'reliability.window', 'request.decline_cooldown_days',
    'request.expiry_before_departure', 'request.max_created_per_day',
    'request.max_pending_per_passenger', 'request.ttl', 'route.max_snap_m', 'route.min_distance_m',
    'route.osrm_dataset_version', 'route.quote_ttl', 'route.shift_notify_threshold_s', 'route.simplify_tolerance_m',
    'series.max_unfunded_renewals', 'series.renewal_funds_deadline', 'trip.arrival_reminder_after',
    'trip.auto_close_after', 'trip.boarding_lead', 'trip.local_time_window', 'trip.max_promise_span', 'trip.min_lead',
    'trip.pickup_dwell_s', 'trip.pin_distance_km', 'trip.publish_min_lead', 'visibility.departure_pin_before_acceptance',
    'visibility.stops_before_acceptance', 'wallet.max_paid_trips_per_driver_day', 'wallet.step_up_max_age'],
  'every other 03 §1.6 row is staff (02 §6.11.8: everything else)');
select is((select count(*)::int from public.app_settings as s where s.key = 'campus.multi_enabled'),
  0, 'campus.multi_enabled is retired and not created (S0-30, 06 AC-14)');
select is((select count(*)::int from public.app_settings as s where s.visibility = 'public' and s.key not like 'fixture.%'),
  10, 'the 10 public rows of B03b are unchanged');
select is(
  (select array_agg(s.key order by s.key) from public.app_settings as s where not s.editable and s.key not like 'fixture.%'
     and s.key not like 'features.%'),
  array['cancel.driver_reason_max_chars', 'chat.purge_after_trip', 'chat.read_only_after_trip',
    'moderation.ban_requires_admin', 'moderation.suspend_days', 'reliability.window',
    'wallet.enabled', 'wallet.legal.max_balance_minor', 'wallet.legal.max_inflow_month_minor', 'wallet.provider'],
  'the read-only rows: 06 §9.9''s read-only rules, the legal ceilings, wallet.enabled (its own RPC, 06 §11) and wallet.provider (the four object keys became editable with their shape rules, B45 part 2c)');
select is(
  (select count(*)::int from public.app_settings as s
   where s.description_key <> 'settings.' || s.key || '.help' and s.key not like 'fixture.%'),
  0, 'every row''s help text key is settings.<key>.help');
select is(
  (select count(*)::int from public.app_settings as s where s.key not like 'fixture.%'
     and s.phase <> case
       when s.key = 'features.live_traffic' then 'X2'
       when s.key in ('features.photos', 'features.vehicles', 'limits.uploads_per_day', 'limits.vehicle_saves_per_day') then 'X1'
       when s.key in ('features.impact', 'features.pricing') or s.key like 'limits.price\_%' then 'X3'
       when s.key in ('features.ratings') or s.key like 'ratings.%' then 'X4'
       when s.key in ('features.urgence', 'urgence.numbers') then 'X5'
       when s.key in ('features.wallet', 'cancel.passenger_late_fee_pct') or s.key like 'wallet.%'
         or s.key like 'release.%' or s.key like 'series.%' then 'X6'
       when s.key like 'features.%' and s.key <> 'features.live_location' then 'X7'
       when s.key like 'auth.%' or s.key like 'app.%' or s.key like 'map.%' or s.key like 'support.%' then 'P1'
       else 'Core' end),
  0, 'every row carries the build tag of 03 §1.6 and 06 §9.9, §9.10 (Core, X1 … X7; P1 for the public config)');
select is(
  (select jsonb_object_agg(s.key, s.value) from public.app_settings as s where s.key in (
    'trip.publish_horizon', 'trip.min_lead', 'request.ttl', 'cancel.passenger_late_before', 'contest.window',
    'reliability.window', 'trip.local_time_window', 'moderation.suspend_days', 'wallet.topup_presets_minor',
    'wallet.legal.max_balance_minor', 'wallet.max_inflow_month_minor', 'profile', 'wallet.enabled',
    'arrival.too_early_leg_factor', 'notify.quiet_hours')),
  '{"trip.publish_horizon": 7, "trip.min_lead": 15, "request.ttl": 12, "cancel.passenger_late_before": 2,
    "contest.window": 1440, "reliability.window": 12, "trip.local_time_window": {"start": "05:00", "end": "22:59"},
    "moderation.suspend_days": [7, 30], "wallet.topup_presets_minor": [500, 1000, 2000],
    "wallet.legal.max_balance_minor": 300000, "wallet.max_inflow_month_minor": 1000000, "profile": "standard",
    "wallet.enabled": false, "arrival.too_early_leg_factor": 0.5,
    "notify.quiet_hours": {"start": "22:00", "end": "07:00", "low_priority_only": true}}'::jsonb,
  'a sample of the 03 §1.6 defaults, as stored');
select is(
  (select jsonb_object_agg(s.key, s.value_schema ->> 'unit') from public.app_settings as s where s.key in (
    'trip.publish_horizon', 'trip.publish_min_lead', 'request.ttl', 'contest.window', 'reliability.window',
    'late.grace_s', 'match.corridor_radius_m')),
  '{"trip.publish_horizon": "days", "trip.publish_min_lead": "minutes", "request.ttl": "hours",
    "contest.window": "minutes", "reliability.window": "months", "late.grace_s": "seconds",
    "match.corridor_radius_m": "metres"}'::jsonb,
  'a duration or a distance is a number whose unit is in its value_schema (06 §11)');
select is(
  (select count(*)::int from public.app_settings as s where not private.value_matches(s.value, s.value_schema)),
  0, 'every row matches its value_schema');

-- ---------------------------------------------------------------------------------------------------------
-- The settings registry (03 §1.6, DL-16; 06 §9.9): trip.publish_min_lead must stay above
-- request.expiry_before_departure outside the demo profile; the product wallet values stay at or below the
-- legal ones. The check runs at commit (a save may change both keys), so each case is made immediate here.
set constraints all immediate;
select is(pg_temp.error_of('update public.app_settings set value = ''15'' where key = ''trip.publish_min_lead'''),
  '{"state": "PT400", "message": "invalid_input", "detail": {"field": "trip.publish_min_lead", "rule": "greater_than",
    "than": "request.expiry_before_departure"}, "hint": "errors.invalid_input"}'::jsonb,
  'registry: a publish lead equal to the request cut-off is refused (invalid_input)');
select is(pg_temp.error_of('update public.app_settings set value = ''10'' where key = ''trip.publish_min_lead''') ->> 'message',
  'invalid_input', 'registry: a publish lead below the request cut-off is refused');
select is(pg_temp.error_of('update public.app_settings set value = ''30'' where key = ''request.expiry_before_departure''') -> 'detail',
  '{"field": "trip.publish_min_lead", "rule": "greater_than", "than": "request.expiry_before_departure"}'::jsonb,
  'registry: raising the request cut-off to the publish lead runs the same pair check (06 §9.9)');
savepoint lead_16;
select is(pg_temp.error_of('update public.app_settings set value = ''16'' where key = ''trip.publish_min_lead''') ->> 'state',
  'none', 'registry: a publish lead one minute above the cut-off is accepted');
rollback to savepoint lead_16;
select is(pg_temp.error_of('update public.app_settings set value = ''29'' where key = ''request.expiry_before_departure''') ->> 'state',
  'none', 'registry: a cut-off one minute below the publish lead is accepted');
savepoint demo_profile;
update public.app_settings set value = '"demo"' where key = 'profile';
select is(pg_temp.error_of('update public.app_settings set value = ''1'' where key = ''trip.publish_min_lead''') ->> 'state',
  'none', 'registry: in the demo profile the pair check does not apply (03 §1.6)');
select is(pg_temp.error_of('update public.app_settings set value = ''"standard"'' where key = ''profile''') -> 'detail',
  '{"field": "trip.publish_min_lead", "rule": "greater_than", "than": "request.expiry_before_departure"}'::jsonb,
  'registry: leaving the demo profile with a lead at or below the cut-off is refused');
rollback to savepoint demo_profile;
select is(pg_temp.error_of('update public.app_settings set value = ''300001'' where key = ''wallet.max_balance_minor''') -> 'detail',
  '{"field": "wallet.max_balance_minor", "rule": "at_most", "than": "wallet.legal.max_balance_minor"}'::jsonb,
  'registry: a product balance ceiling above the legal one is refused (03 §1.6)');
select is(pg_temp.error_of('update public.app_settings set value = ''1000001'' where key = ''wallet.max_inflow_month_minor''') -> 'detail',
  '{"field": "wallet.max_inflow_month_minor", "rule": "at_most", "than": "wallet.legal.max_inflow_month_minor"}'::jsonb,
  'registry: a product monthly inflow above the legal one is refused');
select is(pg_temp.error_of('update public.app_settings set value = ''200000'' where key = ''wallet.max_balance_minor''') ->> 'state',
  'none', 'registry: a product ceiling below the legal one is accepted');
set constraints all deferred;
select is(
  (select c.condeferrable and c.condeferred from pg_catalog.pg_constraint as c
   where c.conrelid = 'public.app_settings'::regclass and c.conname = 'app_settings_registry'),
  true, 'registry: the check is a constraint trigger deferred to commit, so one save may change both keys');

-- Round 2 (B11b): the registry fails closed. An operand it cannot read (a missing key, a duration with no unit)
-- raises instead of skipping the rule; a deleted key of a pair is caught at commit like an update; the check
-- reads the staff rows whatever the role at commit (a deferred trigger runs as the session role, which is
-- authenticated for a SECURITY DEFINER admin_* RPC called through PostgREST); and it serialises saves on one
-- advisory lock, so two saves that each change one key of a pair cannot both pass (write skew). The two last
-- cases read their result inside a savepoint and assert it after the rollback: a rolled-back assertion would
-- also roll back pgTAP's count of the tests run.
set constraints all immediate;
select is(pg_temp.error_of('update public.app_settings set value_schema = ''{"type":"integer","minimum":1}'', value = ''5'' where key = ''trip.publish_min_lead'''),
  '{"state": "XX000", "message": "settings_registry_unreadable", "detail": {"key": "trip.publish_min_lead"}, "hint": null}'::jsonb,
  'registry: a publish lead whose value_schema has no unit is refused, never skipped (fails closed)');
select is(pg_temp.error_of('delete from public.app_settings where key = ''request.expiry_before_departure'''),
  '{"state": "XX000", "message": "settings_registry_unreadable", "detail": {"key": "request.expiry_before_departure"}, "hint": null}'::jsonb,
  'registry: deleting the request cut-off is refused (the pair rule cannot be skipped by a delete)');
select is(pg_temp.error_of('delete from public.app_settings where key = ''wallet.legal.max_balance_minor'''),
  '{"state": "XX000", "message": "settings_registry_unreadable", "detail": {"key": "wallet.legal.max_balance_minor"}, "hint": null}'::jsonb,
  'registry: deleting a legal wallet ceiling is refused');
select is(pg_temp.error_of('delete from public.app_settings where key = ''profile'''),
  '{"state": "XX000", "message": "settings_registry_unreadable", "detail": {"key": "profile"}, "hint": null}'::jsonb,
  'registry: deleting the profile is refused (a missing profile is never read as standard or demo)');
-- Cross-check (B11b): renaming a key of a pair away removes it like a delete, so it is checked the same way; a
-- truncate (which fires no row trigger) is refused. Each result is read inside a savepoint and asserted after
-- its rollback, so a write that is wrongly accepted leaves nothing behind.
savepoint registry_rename;
select pg_temp.error_of('update public.app_settings set key = ''zz.renamed'' where key = ''request.expiry_before_departure''')
  as registry_rename_cutoff \gset
rollback to savepoint registry_rename;
select pg_temp.error_of('update public.app_settings set key = ''zz.renamed'' where key = ''wallet.legal.max_balance_minor''')
  as registry_rename_legal \gset
rollback to savepoint registry_rename;
select pg_temp.error_of('truncate public.app_settings') as registry_truncate \gset
rollback to savepoint registry_rename;
select is(:'registry_rename_cutoff'::jsonb,
  '{"state": "XX000", "message": "settings_registry_unreadable", "detail": {"key": "request.expiry_before_departure"}, "hint": null}'::jsonb,
  'registry: renaming the request cut-off away is refused like its delete');
select is(:'registry_rename_legal'::jsonb,
  '{"state": "XX000", "message": "settings_registry_unreadable", "detail": {"key": "wallet.legal.max_balance_minor"}, "hint": null}'::jsonb,
  'registry: renaming a legal wallet ceiling away is refused');
select is(:'registry_truncate'::jsonb,
  '{"state": "PT403", "message": "forbidden", "detail": {"table": "public.app_settings", "operation": "truncate"}, "hint": "errors.forbidden"}'::jsonb,
  'registry: truncating app_settings is refused (forbidden), never an unchecked removal of every operand');
savepoint registry_lock;
update public.app_settings set value = '31' where key = 'trip.publish_min_lead';
select pg_temp.holds_lock(private.lock_key('settings', '00000000-0000-0000-0000-000000000000')) as registry_lock \gset
rollback to savepoint registry_lock;
select is(:'registry_lock'::boolean, true,
  'registry: the check takes the settings advisory lock before it reads the pair (no write skew between saves)');
set constraints all deferred;
create function public.zz_b11b_save_setting(p_key text, p_value jsonb) returns void
language sql security definer set search_path = '' as $$
  update public.app_settings set value = p_value where key = p_key
$$;
grant execute on function public.zz_b11b_save_setting(text, jsonb) to authenticated;
grant execute on function pg_temp.error_of(text) to authenticated;
savepoint registry_as_member;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('U-DRV'), 'role', 'authenticated')::text, true);
set local role authenticated;
select public.zz_b11b_save_setting('trip.publish_min_lead', '10');
select pg_temp.error_of('set constraints app_settings_registry immediate') as registry_as_member \gset
reset role;
rollback to savepoint registry_as_member;
select is(:'registry_as_member'::jsonb ->> 'message', 'invalid_input',
  'registry: a lead below the cut-off saved by a SECURITY DEFINER function and checked as authenticated is refused (the staff rows are read)');
set constraints all deferred;

select * from finish();
rollback;
