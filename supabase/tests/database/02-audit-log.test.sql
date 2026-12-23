-- B03c: private.audit_log (02 §6.13.5, 08 §13.4: append-only, hash-chained), private.audit() (03 §1.7)
-- with the action catalogue, private.verify_audit_chain() and private.job_runs (02 §6.13.4). T-AUD-01
-- and T-AUD-02. Rolled back.
begin;
select plan(55);

-- The catalogue is empty until the RPCs register their actions (08 §13.4); this test registers its
-- own, inside its transaction, and the rollback removes them (review round 1).
create or replace function private.audit_catalogue() returns jsonb
language sql immutable set search_path = ''
as $$
  select '{
    "settings.update": {"fields": ["value", "home_lat", "message_body"], "reason": true},
    "consent.grant": {"fields": [], "reason": false},
    "booking.accept": {"fields": ["status", "seats", "price", "late"], "reason": false},
    "trip.update": {"fields": ["pin", "note", "lat", "contact"], "reason": false},
    "message.edit": {"fields": ["body"], "reason": false},
    "session.end_all": {"fields": ["session"], "reason": false},
    "moderation.ban": {"fields": [], "reason": true}
  }'::jsonb
$$;

-- Structure: RLS on, no policy, no grant to any client role.
select has_table('private', 'audit_log', 'private.audit_log exists');
select ok((select relrowsecurity from pg_catalog.pg_class where oid = 'private.audit_log'::regclass), 'audit_log has RLS');
select is((select count(*)::int from pg_catalog.pg_policies where schemaname = 'private' and tablename = 'audit_log'), 0, 'audit_log has no policy');
select ok(not has_table_privilege('anon', 'private.audit_log', 'select, insert, update, delete, truncate'), 'anon has no privilege on audit_log');
select ok(not has_table_privilege('authenticated', 'private.audit_log', 'select, insert, update, delete, truncate'), 'authenticated has no privilege on audit_log');
select ok(not has_table_privilege('service_role', 'private.audit_log', 'select, insert, update, delete, truncate'), 'service_role has no privilege on audit_log');
select ok(not has_function_privilege('authenticated', 'private.audit(uuid, text, text, text, jsonb, text)', 'execute'), 'no client role may call private.audit');

-- private.audit(): the actor kind, the reason, the chain. A filled database already holds rows, so "the first row
-- this test writes" is the first one after the newest id so far (0 on an empty log).
select coalesce(max(id), 0) as audit_before from private.audit_log \gset
select lives_ok($$select private.audit(null, 'settings.update', 'app_settings', 'auth.provider', '{"value":["keycloak","azure"]}', 'staging demo')$$, 'audit writes a system row');
select lives_ok($$select private.audit('00000000-0000-4000-8000-000000000001', 'consent.grant', 'consents', '1', '{}', null)$$, 'audit writes a member row');
select is((select actor_kind::text from private.audit_log where id > :audit_before order by id limit 1), 'system', 'a null actor is the system');
select is((select actor_kind::text from private.audit_log order by id desc limit 1), 'member', 'an actor is a member until roles exist (B09)');
select is((select prev_hash from private.audit_log order by id limit 1), decode(repeat('00', 32), 'hex'), 'the first row links to the genesis hash');
select is(
  (select prev_hash from private.audit_log order by id desc limit 1),
  (select row_hash from private.audit_log where id > :audit_before order by id limit 1),
  'each row links to the row before it'
);
select is((select count(*)::int from private.verify_audit_chain()), 0, 'the chain verifies');
set local timezone = 'Pacific/Kiritimati';
select is((select count(*)::int from private.verify_audit_chain()), 0, 'the chain verifies in any session time zone');
reset timezone;

-- The catalogue (review round 1): only a registered action, only its fields, its reason when required.
select throws_ok($$select private.audit(null, 'Settings Update', 'app_settings', 'k', '{}', null)$$, 'PT400', 'invalid_input', 'an action outside the catalogue is refused (a malformed code included)');
select throws_ok($$select private.audit(null, 'report.view', 'reports', 'k', '{}', null)$$, 'PT400', 'invalid_input', 'an unregistered action is refused');
select throws_ok($$select private.audit(null, 'booking.accept', 'bookings', 'k', '{"notes":["a","b"]}', null)$$, 'PT400', 'invalid_input', 'a diff field the action does not list is refused');
select throws_ok($$select private.audit(null, 'moderation.ban', 'profiles', 'k', '{}', null)$$, 'PT400', 'invalid_input', 'a required reason cannot be missing');
select throws_ok($$select private.audit(null, 'moderation.ban', 'profiles', 'k', '{}', '   ')$$, 'PT400', 'invalid_input', 'a required reason cannot be blank');

-- The checks on the stored text: the reason, and a diff with no personal data (08 §13.4, 06 §5.6).
select throws_ok($$select private.audit(null, 'settings.update', 'app_settings', 'k', '{}', repeat('r', 501))$$, '23514', null, 'a reason is at most 500 characters');
select throws_ok($$select private.audit(null, 'moderation.ban', 'profiles', 'k', '{}', 'Contact maya@usj.test')$$, '23514', null, 'a reason cannot carry an e-mail');
select throws_ok($$select private.audit(null, 'trip.update', 'trips', 'k', '{"contact":["", "maya@usj.test"]}', null)$$, '23514', null, 'the diff refuses an e-mail');
select throws_ok($$select private.audit(null, 'trip.update', 'trips', 'k', '{"contact":["", "member@intranet"]}', null)$$, '23514', null, 'the diff refuses a single-label e-mail');
select throws_ok($$select private.audit(null, 'trip.update', 'trips', 'k', '{"pin":[33.8612, 35.4855]}', null)$$, '23514', null, 'the diff refuses a coordinate');
select throws_ok($$select private.audit(null, 'trip.update', 'trips', 'k', '{"note":[33.861, 1]}', null)$$, '23514', null, 'the diff refuses a coordinate with three decimals');
select throws_ok($$select private.audit(null, 'trip.update', 'trips', 'k', '{"note":["", "+000 000 0000"]}', null)$$, '23514', null, 'the diff refuses a phone-shaped value');
select throws_ok($$select private.audit(null, 'trip.update', 'trips', 'k', '{"note":["", "+000.0.000.000"]}', null)$$, '23514', null, 'the diff refuses a dotted phone-shaped value');
select throws_ok($$select private.audit(null, 'trip.update', 'trips', 'k', '{"lat":[1, 2]}', null)$$, '23514', null, 'the diff refuses a location key');
select throws_ok($$select private.audit(null, 'settings.update', 'app_settings', 'k', '{"home_lat":[1, 2]}', 'r')$$, '23514', null, 'the diff refuses a key that contains a location word');
select throws_ok($$select private.audit(null, 'settings.update', 'app_settings', 'k', '{"message_body":["a", "b"]}', 'r')$$, '23514', null, 'the diff refuses a key that contains a body word');
select throws_ok($$select private.audit(null, 'message.edit', 'messages', 'k', '{"body":["", "hello"]}', null)$$, '23514', null, 'the diff refuses a message body');
select throws_ok($$select private.audit(null, 'session.end_all', 'sessions', 'k', '{"session":["", "eyJhbGciOiJIUzI1NiJ9.e30.x"]}', null)$$, '23514', null, 'the diff refuses a token');
select lives_ok($$select private.audit(null, 'booking.accept', 'bookings', 'k', '{"status":["pending","confirmed"],"seats":[1,2],"price":[12.5,13],"late":[false,true]}', null)$$, 'the diff accepts statuses, counts, prices and flags');

-- The request id: a safe identifier only, from PostgREST's request headers.
select set_config('request.headers', '{"x-request-id":"maya@usj.test"}', true);
select private.audit(null, 'consent.grant', 'consents', 'rid-bad', '{}', null);
select is((select request_id from private.audit_log where entity_id = 'rid-bad'), null, 'a request id that is not a plain identifier is not stored');
select set_config('request.headers', '{"x-request-id":"req_123-abc.9"}', true);
select private.audit(null, 'consent.grant', 'consents', 'rid-good', '{}', null);
select is((select request_id from private.audit_log where entity_id = 'rid-good'), 'req_123-abc.9', 'a plain request id is stored');
select set_config('request.headers', '{"x-request-id":"00000000"}', true);
select private.audit(null, 'consent.grant', 'consents', 'rid-phone', '{}', null);
select is((select request_id from private.audit_log where entity_id = 'rid-phone'), null, 'a request id shaped like a phone is not stored (review round 2)');
select set_config('request.headers', '', true);

-- Review round 2 (Codex): phones next to letters or after a date, blank reasons, a diff that is not an object.
select ok(not private.no_personal_data('phone=00000000ext123'), 'a phone followed by letters is found');
select ok(not private.no_personal_data('2026-10-18 00000000'), 'a phone after a date is found');
select ok(private.no_personal_data('on 2026-10-18T08:30:00Z for 3f2a9c10-0000-4000-8000-482917365012, app 1.2.30'), 'a date, a time, a UUID and a version are not personal data');
select throws_ok($$select private.audit(null, 'moderation.ban', 'profiles', 'k', '{}', e'\t\n')$$, 'PT400', 'invalid_input', 'a required reason cannot be only tabs and new lines');
select throws_ok($$select private.audit(null, 'consent.grant', 'consents', 'k', '[]', null)$$, 'PT400', 'invalid_input', 'a diff must be an object');

-- T-AUD-01: update, delete and truncate are refused for every role.
select throws_ok('update private.audit_log set reason = null', 'PT403', 'forbidden', 'the owner cannot update');
select throws_ok('delete from private.audit_log', 'PT403', 'forbidden', 'the owner cannot delete');
select throws_ok('truncate private.audit_log', 'PT403', 'forbidden', 'the owner cannot truncate');
set local role authenticated;
select throws_ok('update private.audit_log set reason = null', '42501', null, 'authenticated cannot update');
reset role;
set local role service_role;
select throws_ok('delete from private.audit_log', '42501', null, 'service_role cannot delete');
reset role;
select set_config('cousj.retention_job', 'on', true);
select throws_ok('update private.audit_log set reason = null', 'PT403', 'forbidden', 'the retention job still cannot update');
select set_config('cousj.retention_job', '', true);

-- T-AUD-02: an owner-level edit breaks the chain, and so does recomputing the edited row's own hash.
alter table private.audit_log disable trigger audit_log_append_only;
update private.audit_log set reason = 'edited' where id = (select min(id) from private.audit_log);
select is(
  (select array_agg(problem order by id) from private.verify_audit_chain()),
  array['row_hash'],
  'verify_audit_chain finds an edited row'
);
update private.audit_log as a set row_hash = sha256(a.prev_hash || convert_to(private.audit_canonical(a), 'UTF8'))
  where a.id = (select min(id) from private.audit_log);
select is(
  (select array_agg(problem order by id) from private.verify_audit_chain()),
  array['prev_hash'],
  'verify_audit_chain finds the break at the next row when the edited row is re-hashed'
);
alter table private.audit_log enable trigger audit_log_append_only;

-- 02 §6.13.4: job_runs.
select has_table('private', 'job_runs', 'private.job_runs exists');
select ok((select relrowsecurity from pg_catalog.pg_class where oid = 'private.job_runs'::regclass), 'job_runs has RLS');
select ok(not has_table_privilege('authenticated', 'private.job_runs', 'select, insert, update, delete'), 'authenticated has no privilege on job_runs');
select throws_ok($$insert into private.job_runs (job, error) values ('job_retention_audit', repeat('e', 1001))$$, '23514', null, 'an error is at most 1,000 characters');
select throws_ok($$insert into private.job_runs (job, error) values ('job_retention_audit', 'failed for maya@usj.test')$$, '23514', null, 'an error cannot carry an e-mail');

select * from finish();
rollback;
