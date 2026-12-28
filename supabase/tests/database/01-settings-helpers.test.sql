-- B03b: the check helpers (02 §1.4), the trigger helpers, the transition guard (02 §9), the P1 enums
-- (02 §4), app_settings (02 §6.11.8) and get_public_config() (DM-2, T-GRANT-1). Rolled back.
begin;
select plan(61);

-- 02 §1.4 check helpers
select ok(private.is_clean_text('Hamra pickup', 60), 'is_clean_text: plain text');
select ok(private.is_clean_text(e'line one\nline two', 60), 'is_clean_text: a new line is allowed');
select ok(not private.is_clean_text('', 60), 'is_clean_text: empty is refused');
select ok(not private.is_clean_text(repeat('a', 61), 60), 'is_clean_text: over the maximum is refused');
select ok(not private.is_clean_text('bell' || chr(7), 60), 'is_clean_text: a control character is refused');
select ok(not private.is_clean_text(e'tab\there', 60), 'is_clean_text: a tab is refused');
select ok(not private.is_clean_text('pickup' || chr(133), 60), 'is_clean_text: a C1 control character is refused (review round 1)');

select ok(private.weekdays_ok('{1,3,5}'::smallint[]), 'weekdays_ok: Monday, Wednesday, Friday');
select ok(not private.weekdays_ok('{}'::smallint[]), 'weekdays_ok: empty is refused');
select ok(not private.weekdays_ok('{0}'::smallint[]), 'weekdays_ok: 0 is refused');
select ok(not private.weekdays_ok('{8}'::smallint[]), 'weekdays_ok: 8 is refused');
select ok(not private.weekdays_ok('{2,2}'::smallint[]), 'weekdays_ok: a duplicate is refused');

select ok(private.arrival_evidence_ok('{"dist_bucket":"le150","acc_bucket":"le20","dwell_s":600,"mocked_seen":false,"teleport_seen":false,"live_share":true,"app_version":"1.2.30"}'), 'arrival_evidence_ok: every allowed key');
select ok(private.arrival_evidence_ok('{}'), 'arrival_evidence_ok: an empty object');
select ok(not private.arrival_evidence_ok('{"lat":"33.8612"}'), 'arrival_evidence_ok: an unknown key is refused');
select ok(not private.arrival_evidence_ok('{"dist_bucket":"le10"}'), 'arrival_evidence_ok: an unknown bucket is refused');
select ok(not private.arrival_evidence_ok('{"dwell_s":15}'), 'arrival_evidence_ok: dwell_s must be a multiple of 10');
select ok(not private.arrival_evidence_ok('{"dwell_s":610}'), 'arrival_evidence_ok: dwell_s at most 600');
select ok(not private.arrival_evidence_ok('{"mocked_seen":"yes"}'), 'arrival_evidence_ok: a flag must be a boolean');
select ok(not private.arrival_evidence_ok('{"app_version":"33.8612"}'), 'arrival_evidence_ok: no coordinate can pass as a version');
select ok(not private.arrival_evidence_ok('[]'), 'arrival_evidence_ok: not an object');

select ok(private.params_ok('{"seats":2,"name":"Maya","late":true}'), 'params_ok: flat strings, numbers and booleans');
select ok(not private.params_ok('{"a":{"b":1}}'), 'params_ok: a nested object is refused');
select ok(not private.params_ok('{"a":[1]}'), 'params_ok: an array value is refused');
select ok(not private.params_ok('[1]'), 'params_ok: not an object');
select ok(not private.params_ok(jsonb_build_object('a', repeat('x', 2100))), 'params_ok: over 2 kB is refused');

select is(private.search_key('Élie', 'Haddad'), 'elie haddad', 'search_key: lower case, accents removed');
select is(private.plate_hint('B 123 456'), '•• 56', 'plate_hint: the last two digits only');
select is(private.plate_hint('B12'), '•• 12', 'plate_hint: a two-digit plate keeps the letter hidden');
select is(private.plate_hint('B1'), '•• 1', 'plate_hint: never the letter, so a one-digit plate is not shown whole');

-- Trigger helpers: touch_updated_at, forbid_update_delete (only the retention job may delete)
create table private.probe_touch (id int primary key, note text, updated_at timestamptz not null);
create trigger probe_touch before update on private.probe_touch for each row execute function private.touch_updated_at();
insert into private.probe_touch values (1, 'a', '2000-01-01');
update private.probe_touch set note = 'b' where id = 1;
select is((select updated_at from private.probe_touch), now(), 'touch_updated_at sets updated_at on update');

create table private.probe_log (id int primary key);
create trigger probe_log before update or delete on private.probe_log for each row execute function private.forbid_update_delete();
insert into private.probe_log values (1), (2);
select throws_ok('update private.probe_log set id = 3 where id = 1', 'PT403', 'forbidden', 'forbid_update_delete refuses an update');
select throws_ok('delete from private.probe_log where id = 1', 'PT403', 'forbidden', 'forbid_update_delete refuses a delete');
select set_config('cousj.retention_job', 'on', true);
select lives_ok('delete from private.probe_log where id = 2', 'the retention job may delete');
select throws_ok('update private.probe_log set id = 5 where id = 1', 'PT403', 'forbidden', 'the retention job may still not update');
select set_config('cousj.retention_job', '', true);

-- 02 §9: the transition guard (B28 lists the first edges, trips' and trip_stops'; 17-trips checks each one, so
-- the refused edge here is one 02 §9 never lists: completed is terminal)
select lives_ok($$select private.check_transition('trips', 'scheduled', 'scheduled')$$, 'check_transition: an unchanged status passes');
select throws_ok($$select private.check_transition('trips', 'completed', 'scheduled')$$, 'PT409', 'invalid_state', 'check_transition: an edge no migration listed is refused');

-- 02 §4: the P1 enums
select enum_has_labels('public', 'account_status', array['active', 'suspended', 'banned', 'deleting'], 'account_status');
select enum_has_labels('public', 'setting_visibility', array['public', 'member', 'staff'], 'setting_visibility');
select enum_has_labels('public', 'actor_kind', array['member', 'moderator', 'admin', 'system'], 'actor_kind');
select is(
  (select count(*)::int from pg_catalog.pg_type t join pg_catalog.pg_namespace n on n.oid = t.typnamespace
   where n.nspname = 'public' and t.typtype = 'e' and t.typname = any (array[
     'member_badge', 'badge_source', 'account_status', 'staff_role', 'attestation_kind', 'consent_purpose',
     'consent_action', 'legal_document_kind', 'faculty_kind', 'setting_visibility', 'place_kind', 'actor_kind',
     'outbox_status', 'push_provider', 'device_platform'])),
  15,
  'the 15 P1 enums exist'
);

-- 02 §6.11.8: app_settings, its rows, its grants and RLS
select is(
  (select array_agg(key order by key) from public.app_settings where visibility = 'public'),
  array['app.environment_label', 'app.maintenance', 'app.min_version', 'auth.provider', 'map.glyphs_url',
        'map.sprite_url', 'map.tiles_source', 'map.tiles_url', 'support.contact_email', 'wallet.provider'],
  'the public rows of 02 §6.11.8'
);
select ok((select relrowsecurity from pg_catalog.pg_class where oid = 'public.app_settings'::regclass), 'app_settings has RLS');
select ok(not has_table_privilege('anon', 'public.app_settings', 'select'), 'anon cannot read app_settings');
select ok(has_column_privilege('authenticated', 'public.app_settings', 'value', 'select'), 'authenticated may read value');
select ok(not has_column_privilege('authenticated', 'public.app_settings', 'updated_by', 'select'), 'authenticated may not read updated_by');
select ok(not has_column_privilege('authenticated', 'public.app_settings', 'reason', 'select'), 'authenticated may not read reason');
select ok(not has_table_privilege('authenticated', 'public.app_settings', 'insert, update, delete'), 'authenticated has no DML');

insert into public.app_settings (key, value, value_schema, visibility, setting_group, phase, description_key)
values ('probe.member', 'true', '{"type":"boolean"}', 'member', 'probe', 'P1', 'settings.probe.member'),
       ('probe.staff', 'true', '{"type":"boolean"}', 'staff', 'probe', 'P1', 'settings.probe.staff');
set local role authenticated;
select is((select count(*)::int from public.app_settings where key like 'probe.%'), 1, 'authenticated sees member rows, not staff rows');
reset role;

-- Validation: the value must match its schema (type, enum, minimum, maximum, items)
select throws_ok($$insert into public.app_settings (key, value, value_schema, setting_group, phase, description_key) values ('probe.type', '"x"', '{"type":"boolean"}', 'probe', 'P1', 'k')$$, '23514', null, 'a value of the wrong type is refused');
select throws_ok($$insert into public.app_settings (key, value, value_schema, setting_group, phase, description_key) values ('probe.enum', '"azure2"', '{"type":"string","enum":["keycloak","azure"]}', 'probe', 'P1', 'k')$$, '23514', null, 'a value outside the enum is refused');
select throws_ok($$insert into public.app_settings (key, value, value_schema, setting_group, phase, description_key) values ('probe.max', '11', '{"type":"integer","minimum":1,"maximum":10}', 'probe', 'P1', 'k')$$, '23514', null, 'a value over the maximum is refused');
select throws_ok($$insert into public.app_settings (key, value, value_schema, setting_group, phase, description_key) values ('probe.int', '1.5', '{"type":"integer"}', 'probe', 'P1', 'k')$$, '23514', null, 'a fraction is not an integer');
select throws_ok($$insert into public.app_settings (key, value, value_schema, setting_group, phase, description_key) values ('probe.items', '[1,"a"]', '{"type":"array","items":{"type":"integer"}}', 'probe', 'P1', 'k')$$, '23514', null, 'an array item of the wrong type is refused');
select throws_ok($$insert into public.app_settings (key, value, value_schema, setting_group, phase, description_key) values ('Bad Key', 'true', '{"type":"boolean"}', 'probe', 'P1', 'k')$$, '23514', null, 'a malformed key is refused');
select throws_ok($$select private.validate_setting('auth.provider', '"github"')$$, 'PT400', 'invalid_input', 'validate_setting refuses a value outside the schema');
-- Review round 1 (Codex): a malformed schema is refused when it is written, and a SQL NULL never matches.
select throws_ok($$insert into public.app_settings (key, value, value_schema, setting_group, phase, description_key) values ('probe.bound', '[]', '{"type":"array","items":{"type":"integer","minimum":"oops"}}', 'probe', 'P1', 'k')$$, '23514', null, 'a schema with a non-numeric bound is refused, even under items of an empty array');
select throws_ok($$insert into public.app_settings (key, value, value_schema, setting_group, phase, description_key) values ('probe.kind', 'true', '{"type":"bool"}', 'probe', 'P1', 'k')$$, '23514', null, 'a schema with an unknown type is refused');
select ok(not private.value_matches(null, '{"type":"integer"}'), 'a SQL NULL never matches, not even an integer schema');

-- DM-2 and T-GRANT-1: get_public_config() is the only function anon may execute
set local role anon;
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.get_public_config()) k),
  array['app.environment_label', 'app.maintenance', 'app.min_version', 'auth.provider', 'map.glyphs_url',
        'map.sprite_url', 'map.tiles_source', 'map.tiles_url', 'support.contact_email', 'wallet.provider'],
  'get_public_config returns exactly the public rows, to anon'
);
reset role;
select is(
  (select array_agg(n.nspname || '.' || p.proname order by p.proname)
   from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private', 'svc') and has_function_privilege('anon', p.oid, 'execute')),
  array['public.get_public_config'],
  'T-GRANT-1: anon executes only get_public_config in our schemas'
);

select * from finish();
rollback;
