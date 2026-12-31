-- B45 part 1 (06 §9.9, §9.10, §11; 08 §5.9): admin_list_settings, admin_update_settings and the step-up cap. Who may
-- execute what is the generated matrix (supabase/tests/rpc/). Fictitious personas only; rolled back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(81);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- One statement as a persona (aal2 for MOD and ADM, p_aal1 for a session before MFA, p_stale for an old SSO):
-- its result as jsonb, or {state, message, hint, detail} when it raises. The owner again afterwards.
create function pg_temp.run_as(p_code text, p_sql text, p_aal1 boolean default false, p_stale boolean default false)
returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_hint text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code, p_stale, p_aal1);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_hint = pg_exception_hint,
      v_detail = pg_exception_detail;
    v := jsonb_build_object('state', v_state, 'message', v_message, 'hint', nullif(v_hint, ''),
      'detail', case when v_detail ~ '^[{]' then v_detail::jsonb end, 'raw', v_detail);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- admin_update_settings as ADM with a ready reason; p_changes as text.
create function pg_temp.save(p_changes text, p_reason text default 'matrix check of the settings save') returns jsonb
language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_update_settings(%L::jsonb, %L)', p_changes, p_reason))
$$;

create function pg_temp.val(p_key text) returns jsonb
language sql stable as $$ select s.value from public.app_settings as s where s.key = p_key $$;
create function pg_temp.ver(p_key text) returns integer
language sql stable as $$ select s.version from public.app_settings as s where s.key = p_key $$;
create function pg_temp.audits(p_action text) returns bigint
language sql stable as $$ select count(*) from private.audit_log as a where a.action = p_action $$;

-- 1. admin_list_settings: the admin reads everything, in key order within a group.
select is(
  jsonb_array_length(pg_temp.run_as('ADM', 'select public.admin_list_settings()')),
  (select count(*)::int from public.app_settings),
  'an admin reads every registry row');
select is(
  (pg_temp.run_as('ADM', 'select public.admin_list_settings()') -> 0) ?& array[
    'key', 'value', 'value_schema', 'editable', 'group', 'phase', 'description_key', 'version', 'updated_at', 'reason'],
  true, 'a row carries the registry columns of 06 §11');
select is(
  (pg_temp.run_as('ADM', 'select public.admin_list_settings()') -> 0) ? 'updated_by',
  false, 'a row names no staff member (updated_by stays out)');
select is(
  (select count(*)::int from jsonb_array_elements(pg_temp.run_as('ADM', $$select public.admin_list_settings('cancel')$$)) as e
    where e ->> 'group' = 'cancel'),
  (select count(*)::int from public.app_settings where setting_group = 'cancel'),
  'a group filter returns that group alone, all of it');
select is(
  jsonb_array_length(pg_temp.run_as('ADM', $$select public.admin_list_settings('no_such_group')$$)), 0,
  'an unknown group is an empty list');
-- A moderator reads the rules groups only (06 §9.9), never the public config, the flags or the wallet.
select ok(
  (select count(*) from jsonb_array_elements(pg_temp.run_as('MOD', 'select public.admin_list_settings()')) as e
    where e ->> 'group' = 'cancel') > 0,
  'a moderator reads the cancellation rules');
select is(
  (select count(*)::int from jsonb_array_elements(pg_temp.run_as('MOD', 'select public.admin_list_settings()')) as e
    where e ->> 'group' in ('wallet', 'features', 'public_config', 'support', 'profile', 'limits', 'notify', 'ratings', 'route', 'pin')),
  0, 'a moderator reads no key of the other groups');
select is(
  pg_temp.run_as('MOD', $$select public.admin_list_settings('wallet')$$) ->> 'message', 'forbidden',
  'a moderator asking for a group outside the rules is forbidden');
select is(
  jsonb_array_length(pg_temp.run_as('MOD', $$select public.admin_list_settings('late')$$)),
  (select count(*)::int from public.app_settings where setting_group = 'late'),
  'a moderator reads the late-arrival group');
select is(pg_temp.run_as('U-UNR', 'select public.admin_list_settings()') ->> 'message', 'forbidden', 'a member reads no settings');
select is(pg_temp.run_as('U-SUS', 'select public.admin_list_settings()') ->> 'message', 'forbidden', 'a suspended member reads no settings');
select is(
  pg_temp.run_as('MOD', 'select public.admin_list_settings()', true) ->> 'message', 'mfa_required', 'aal1 is refused');
select is(pg_temp.run_as('anon', 'select public.admin_list_settings()') ->> 'state', '42501', 'anon cannot execute it');

-- 2. admin_update_settings: refusals first (06 §9.9 acceptance).
select is(pg_temp.run_as('MOD', $$select public.admin_update_settings('[]', 'a reason of enough length')$$) ->> 'message',
  'forbidden', 'a moderator may not save (06 §9.9 acceptance)');
select is(pg_temp.run_as('U-UNR', $$select public.admin_update_settings('[]', 'a reason of enough length')$$) ->> 'message',
  'forbidden', 'a member may not save');
select is(
  pg_temp.run_as('ADM', $$select public.admin_update_settings('[]', 'a reason of enough length')$$, true) ->> 'message',
  'mfa_required', 'aal1 is refused');
select is(pg_temp.run_as('anon', $$select public.admin_update_settings('[]', 'a reason of enough length')$$) ->> 'state',
  '42501', 'anon cannot execute it');
select is(
  pg_temp.save('[{"key":"app.maintenance","value":true,"expected_version":1}]', 'short') ->> 'message', 'reason_required',
  'a reason under 10 characters is refused');
select is(pg_temp.save('{"key":"app.maintenance"}') ->> 'message', 'invalid_input', 'a save that is not a list is refused');
select is(pg_temp.save('[]') ->> 'message', 'invalid_input', 'an empty save is refused');
select is(pg_temp.save('[{"key":"app.maintenance","value":true}]') ->> 'message', 'invalid_input',
  'a change with no expected_version is refused');
select is(pg_temp.save('[{"key":"app.maintenance","value":true,"expected_version":1,"extra":1}]') ->> 'message',
  'invalid_input', 'a change with an unknown field is refused');
select is(
  pg_temp.save('[{"key":"app.maintenance","value":true,"expected_version":1},{"key":"app.maintenance","value":false,"expected_version":1}]')
    -> 'detail' ->> 'rule',
  'duplicate_key', 'one key twice in a save is refused');
select is(pg_temp.save('[{"key":"no.such_key","value":1,"expected_version":1}]') ->> 'message', 'not_found', 'an unknown key is not_found');
select is(pg_temp.save('[{"key":"features.group_chat","value":true,"expected_version":1}]') ->> 'message',
  'setting_not_editable', 'a read-only key is refused (06 §9.10: a flag stays off until its step)');
select is(pg_temp.save('[{"key":"features.group_chat","value":true,"expected_version":1}]') ->> 'state', 'PT403',
  'setting_not_editable is PT403');
select is(pg_temp.save('[{"key":"app.maintenance","value":"yes","expected_version":1}]') -> 'detail' ->> 'rule', 'value_schema',
  'a value outside its schema is invalid_input (06 §9.9 acceptance)');
select is(pg_temp.save('[{"key":"app.maintenance","value":false,"expected_version":1}]') -> 'detail' ->> 'rule', 'no_change',
  'a value equal to the stored one is refused, so no empty version is written');
select is(pg_temp.audits('settings.update'), 0::bigint, 'no refusal wrote an audit row');

-- 3. A save: the version moves, the reason and the editor are kept, one audit row per key.
select is(
  pg_temp.save('[{"key":"app.maintenance","value":true,"expected_version":1},{"key":"app.environment_label","value":"Staging","expected_version":1}]')
    -> 0 ->> 'version', '2', 'a save returns the new version of its first key');
select is(pg_temp.val('app.maintenance'), 'true'::jsonb, 'the maintenance flag changed');
select is(pg_temp.val('app.environment_label'), '"Staging"'::jsonb, 'both keys of the save changed');
select is(
  (select s.reason || '|' || (s.updated_by = pg_temp.uid('ADM'))::text from public.app_settings as s where s.key = 'app.maintenance'),
  'matrix check of the settings save|true', 'the reason and the editor are stored');
select is(pg_temp.audits('settings.update'), 2::bigint, 'one audit row per key');
select is(
  (select a.diff from private.audit_log as a where a.action = 'settings.update' and a.entity_id = 'app.maintenance'),
  '{"key":"app.maintenance","old":false,"new":true,"version":2}'::jsonb, 'the audit row holds the old and the new value');
select is(
  (select a.reason from private.audit_log as a where a.action = 'settings.update' and a.entity_id = 'app.environment_label'),
  'matrix check of the settings save', 'the reason is shared by both rows');

-- 4. version_conflict (06 §9.9 acceptance: two admins saving the same key).
select is(pg_temp.save('[{"key":"app.maintenance","value":false,"expected_version":1}]') ->> 'message', 'version_conflict',
  'the second admin with a stale version gets version_conflict');
select is(pg_temp.save('[{"key":"app.maintenance","value":false,"expected_version":1}]') -> 'detail' ->> 'version', '2',
  'it names the current version');
select is(pg_temp.save('[{"key":"app.maintenance","value":false,"expected_version":1}]') ->> 'state', 'PT409', 'version_conflict is PT409');

-- 5. A batch is whole or nothing.
select is(
  pg_temp.save('[{"key":"request.ttl","value":6,"expected_version":1},{"key":"request.max_pending_per_passenger","value":"many","expected_version":1}]')
    ->> 'message', 'invalid_input', 'a batch with one bad value is refused');
select is(pg_temp.ver('request.ttl') || '|' || pg_temp.val('request.ttl')::text, '1|12', 'its good change was not applied');
select is(pg_temp.audits('settings.update'), 2::bigint, 'and wrote no audit row');

select is(pg_temp.save('[{"key":"wallet.step_up_max_age","value":11.0,"expected_version":1}]') -> 'detail' ->> 'rule', 'integer',
  'an integer written 11.0 is refused (a reader casting it to int would fail)');
select is(pg_temp.save('[{"key":"request.ttl","value":100000000000000000000,"expected_version":1}]') -> 'detail' ->> 'rule',
  'value_schema', 'a huge integer is refused (the unit''s maximum)');
select is(pg_temp.save('[{"key":"wallet.topup_presets_minor","value":[500.0],"expected_version":1}]') -> 'detail' ->> 'rule', 'integer',
  'the items of an integer list are checked the same way');
select is(pg_temp.save('[{"key":"trip.local_time_window","value":{},"expected_version":1}]') -> 'detail' ->> 'rule', 'shape',
  'an object key has its shape rule since B45 part 2c (an empty window would switch its readers'' guard off)');
select is(pg_temp.save('[{"key":"app.maintenance","value":false,"expected_version":5}]') ->> 'message', 'version_conflict',
  'an expected_version ahead of the stored one is a conflict too');
select is(
  pg_temp.save((select jsonb_agg(jsonb_build_object('key', 'k' || g, 'value', 1, 'expected_version', 1))::text
    from generate_series(1, 51) as g)) -> 'detail' ->> 'rule', 'list_of_1_to_50', 'a save of 51 changes is refused');
select is(pg_temp.save('[{"key":"wallet.max_balance_minor","value":400,"expected_version":1}]') -> 'detail' ->> 'rule', 'at_most',
  'lowering the maximum balance under a stored preset is refused though the presets are not in the save');
create function pg_temp.save_and_commit(p_changes text) returns jsonb
language plpgsql as $$
begin
  perform public.admin_update_settings(p_changes::jsonb, 'matrix check of the legal ceiling');
  set constraints all immediate;
  return null;
end;
$$;
grant execute on function pg_temp.save_and_commit(text) to authenticated;
select is(
  pg_temp.run_as('ADM', $$select pg_temp.save_and_commit('[{"key":"wallet.max_balance_minor","value":400000,"expected_version":1}]')$$)
    ->> 'message', 'invalid_input', 'a maximum balance over the legal one is refused at commit');
select is(pg_temp.ver('wallet.max_balance_minor'), 1, 'and nothing of it was kept');

select is(pg_temp.save('[{"key":"chat.max_chars","value":3000000000,"expected_version":1}]') -> 'detail' ->> 'rule', 'value_schema',
  'a key with no unit has a maximum of 1,000,000');
select is(pg_temp.save('[{"key":"trip.publish_horizon","value":100000000,"expected_version":1}]') -> 'detail' ->> 'rule', 'value_schema',
  'a number of days has a maximum of 366, so 24 * the horizon cannot overflow');
select is(pg_temp.save('[{"key":"wallet.topup_presets_minor","value":[3000000000],"expected_version":1}]') -> 'detail' ->> 'rule',
  'integer', 'an integer list item outside int4 is refused');
select is(
  pg_temp.run_as('ADM', $$select public.admin_update_settings('[{"key":"auth.provider","value":"azure","expected_version":1}]', 'matrix check of the step-up')$$,
    false, true) ->> 'message', 'reauth_required', 'an auth.* change needs a fresh SSO (08 §5.9; the fixture SSO is 11 minutes old)');
select is(
  pg_temp.run_as('ADM', $$select public.admin_update_settings('[{"key":"wallet.topup_min_minor","value":200,"expected_version":1}]', 'matrix check of the step-up')$$,
    false, true) ->> 'message', 'reauth_required', 'so does a wallet.* change, the step-up window itself included');
select is(
  pg_temp.run_as('ADM', $$select public.admin_update_settings('[{"key":"request.note_max_chars","value":150,"expected_version":1}]', 'matrix check of the step-up')$$,
    false, true) -> 0 ->> 'version', '2', 'any other key saves with the older SSO');
select is(pg_temp.save('[{"key":"arrival.too_early_leg_factor","value":0.999,"expected_version":1}]') -> 0 ->> 'version', '2',
  'a three-decimal number saves');
select is(
  (select a.diff from private.audit_log as a where a.action = 'settings.update' and a.entity_id = 'arrival.too_early_leg_factor'),
  '{"key":"arrival.too_early_leg_factor","old":0.5,"new":"0,999","version":2}'::jsonb,
  'and its audit row keeps the value as text with a decimal comma, not withheld');
select is(pg_temp.save('[{"key":"arrival.too_early_leg_factor","value":0.12345678,"expected_version":2}]') -> 0 ->> 'version', '3',
  'a number with eight decimals saves too (its text would read as a phone number)');
select is(
  (select a.diff ->> 'new' from private.audit_log as a
    where a.action = 'settings.update' and a.entity_id = 'arrival.too_early_leg_factor' and (a.diff ->> 'version') = '3'),
  'withheld', 'and its audit row says withheld');
select is(
  pg_temp.save((select jsonb_build_array(jsonb_build_object('key', 'moderation.denylist',
    'value', (select jsonb_agg('t' || g) from generate_series(1, 501) as g), 'expected_version', 1))::text)) -> 'detail' ->> 'rule',
  'max_length', 'a word list over 500 terms is refused');
select is(pg_temp.save('[{"key":"route.osrm_dataset_version","value":"a b","expected_version":1}]') -> 'detail' ->> 'rule', 'format',
  'a dataset version is a short token');

-- 6. The cap on the step-up window (B41 follow-up): 1 to 60 minutes.
select is(pg_temp.save('[{"key":"wallet.step_up_max_age","value":61,"expected_version":1}]') -> 'detail' ->> 'rule', 'value_schema',
  'a step-up window over 60 minutes is refused');
select is(pg_temp.save('[{"key":"wallet.step_up_max_age","value":0,"expected_version":1}]') ->> 'message', 'invalid_input',
  'a step-up window of 0 is refused');
select is(pg_temp.save('[{"key":"wallet.step_up_max_age","value":60,"expected_version":1}]') -> 0 ->> 'version', '2',
  'a window of 60 minutes is allowed');
select is(
  (select s.value_schema ->> 'maximum' from public.app_settings as s where s.key = 'wallet.step_up_max_age'), '60',
  'the registry row carries the maximum');

-- 7. The console's per-key rules and the cross-key checks (06 §9.9, §9.10, §11).
select is(pg_temp.save('[{"key":"support.contact_email","value":"not an address","expected_version":1}]') ->> 'message',
  'invalid_input', 'a contact e-mail must look like one');
select is(pg_temp.save('[{"key":"support.contact_email","value":"help@usj.test","expected_version":1}]') -> 0 ->> 'version', '2',
  'a valid contact e-mail is saved');
select is(
  (select a.diff from private.audit_log as a where a.action = 'settings.update' and a.entity_id = 'support.contact_email'),
  '{"key":"support.contact_email","old":"","new":"withheld","version":2}'::jsonb,
  'an address the audit log refuses is logged as withheld, and the save still succeeds');
select is(pg_temp.save('[{"key":"support.contact_email","value":"other@usj.test","expected_version":2}]') -> 0 ->> 'version', '3',
  'changing one address for another is logged as withheld both ways and saves');
select is(pg_temp.save(format('[{"key":"app.environment_label","value":%s,"expected_version":2}]', to_jsonb(repeat('x', 61))))
  ->> 'message', 'invalid_input', 'an environment label over 60 characters is refused');
select is(pg_temp.save('[{"key":"app.min_version","value":{"android":"1.2.3","ios":"v1"},"expected_version":1}]') ->> 'message',
  'invalid_input', 'a minimum version must be x.y.z for both platforms');
select is(pg_temp.save('[{"key":"app.min_version","value":{"android":"1.2.3","ios":"1.0.0"},"expected_version":1}]') -> 0 ->> 'version',
  '2', 'a valid minimum version is saved');
select is(pg_temp.save('[{"key":"map.tiles_url","value":"http://tiles.usj.test/x","expected_version":1}]') ->> 'message',
  'invalid_input', 'a map URL must be https or empty');
select is(pg_temp.save('[{"key":"late.grace_s","value":900,"expected_version":1}]') -> 'detail' ->> 'rule', 'less_than',
  'late.grace_s must stay under late.full_refund_after_s (06 §9.9)');
select is(pg_temp.save('[{"key":"late.full_refund_after_s","value":200,"expected_version":1}]') ->> 'message', 'invalid_input',
  'and the other way round');
select is(pg_temp.save('[{"key":"late.grace_s","value":100,"expected_version":1},{"key":"late.full_refund_after_s","value":200,"expected_version":1}]')
  -> 0 ->> 'version', '2', 'one save may move both keys of the pair');
select is(pg_temp.save('[{"key":"wallet.topup_presets_minor","value":[500,400000],"expected_version":1}]') -> 'detail' ->> 'rule',
  'at_most', 'a top-up preset above the maximum balance is refused');

-- 8. The audit catalogue keeps every earlier entry and adds settings.update with a reason.
select is(private.audit_catalogue() -> 'settings.update', '{"fields": ["key", "old", "new", "version"], "reason": true}'::jsonb,
  'settings.update is catalogued with its reason');
select ok(private.audit_catalogue() ?& array['role.grant', 'report.view', 'moderation.ban', 'moderation.lift'],
  'the earlier entries survive');

select * from finish();
rollback;
