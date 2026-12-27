-- B59 (06 §9.3, review-log X1-10): a moderator removes a member's photo. Who may execute is the generated matrix;
-- this file proves what the call does. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(23);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- One removal as a persona (aal2 for staff), keeping its effects: its jsonb result, or the error's message.
create function pg_temp.remove(p_code text, p_target text, p_reports uuid[] default '{}', p_kind text default 'profile_photo',
  p_reason text default 'This photo breaks the rules.', p_key uuid default null) returns text
language plpgsql as $$
declare
  v jsonb;
  v_target uuid := pg_temp.uid(p_target);
begin
  begin
    perform tests.authenticate_as(p_code);
    v := public.admin_remove_content(p_kind, v_target, p_reason, 'Please choose another photo.', p_reports, p_key);
  exception when others then
    reset role;
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    return sqlerrm;
  end;
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return case when v ? 'action_id' then 'ok' else v::text end;
end;
$$;

create function pg_temp.rep(p_n int, p_status text, p_target text, p_reporter text default 'U-ACC') returns uuid
language plpgsql as $$
declare
  v_id constant uuid := format('a3900000-0000-4000-8000-0000000009%s', lpad(p_n::text, 2, '0'))::uuid;
begin
  insert into public.reports (id, reporter_id, target_kind, target_user_id, category, source, evidence, status)
  values (v_id, pg_temp.uid(p_reporter), 'member', pg_temp.uid(p_target), 'harassment', 'chat',
    jsonb_build_object('schema', 1), p_status::public.report_status);
  return v_id;
end;
$$;

update public.profiles as p set avatar_path = p.id::text || '/0a000000-0000-4000-8000-000000000001.jpg'
where p.id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'), pg_temp.uid('MOD'), pg_temp.uid('ADM'));
select pg_temp.rep(1, 'in_review', 'U-DRV') as r1, pg_temp.rep(2, 'open', 'U-DRV') as ropen,
  pg_temp.rep(3, 'escalated', 'U-DRV') as resc, pg_temp.rep(4, 'in_review', 'U-REQ') as rother,
  pg_temp.rep(5, 'open', 'U-ACC', 'MOD') as rmine, pg_temp.rep(6, 'in_review', 'U-DRV', 'ADM') as radm \gset

select is(pg_temp.remove('MOD', 'U-DRV', p_kind => 'message'), 'invalid_input', 'a message is admin_remove_message''s');
select is(pg_temp.remove('MOD', 'U-DRV', p_reason => 'short'), 'reason_required', 'a reason');
select is(pg_temp.remove('MOD', 'MOD'), 'self_action_forbidden', 'not their own');
select is(pg_temp.remove('MOD', 'ADM'), 'forbidden', 'a staff member''s photo is an admin''s');
select is(pg_temp.remove('MOD', 'U-REQ'), 'invalid_state', 'no photo to remove');
select is(pg_temp.remove('MOD', 'U-DRV', array[:'ropen'::uuid]), 'invalid_state', 'a report nobody took');
select is(pg_temp.remove('MOD', 'U-DRV', array[:'rother'::uuid]), 'invalid_input', 'a report about someone else');
select is(pg_temp.remove('MOD', 'U-ACC'), 'involved_party', 'a member they reported');
select is(pg_temp.remove('MOD', 'U-DRV', array[:'resc'::uuid]), 'forbidden', 'an escalated report is an admin''s');

select is(pg_temp.remove('MOD', 'U-DRV', array[:'r1'::uuid, :'radm'::uuid], p_key => '0b590000-0000-4000-8000-000000000001'), 'ok',
  'removed');
select is((select avatar_path from public.profiles where id = pg_temp.uid('U-DRV')), null, 'no photo left');
select is((select count(*)::int from private.storage_deletions
  where path = pg_temp.uid('U-DRV')::text || '/0a000000-0000-4000-8000-000000000001.jpg'), 1, 'the object is queued');
select results_eq($q$select action::text, content_kind, content_ref, report_ids from public.moderation_actions
  where target_user_id = pg_temp.uid('U-DRV')$q$,
  format($q$values ('remove_content', 'profile_photo', '0a000000-0000-4000-8000-000000000001', array[%L::uuid, %L::uuid])$q$, :'r1', :'radm'),
  'the decision');
select is((select status::text from public.reports where id = :'r1'), 'in_review', 'the report stays as it is');
select is((select count(*)::int from public.notifications where user_id = pg_temp.uid('U-DRV') and type = 'content.removed'),
  1, 'the member is told');
select is((select count(*)::int from private.audit_log where action = 'moderation.remove_content'
  and entity_id = pg_temp.uid('U-DRV')::text), 1, 'audited');
select is(pg_temp.remove('MOD', 'U-DRV', array[:'r1'::uuid, :'radm'::uuid], p_key => '0b590000-0000-4000-8000-000000000001'), 'ok',
  'the same request again answers the same');
select is((select count(*)::int from public.moderation_actions where target_user_id = pg_temp.uid('U-DRV')), 1,
  'and decides nothing twice');
select is(pg_temp.remove('ADM', 'MOD'), 'ok', 'an admin removes a moderator''s photo');

select is((select ctx ->> 'user_message' from public.notifications
  where user_id = pg_temp.uid('U-DRV') and type = 'content.removed'), 'Please choose another photo.',
  'with the moderator''s words to them');
-- 06 R-11: an admin who filed one of the listed reports reads the row without who decided it or why.
create function pg_temp.seen(p_member text default 'U-DRV') returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_filter jsonb := jsonb_build_object('entity', 'user', 'entity_id', pg_temp.uid(p_member));
begin
  perform tests.authenticate_as('ADM');
  v := public.admin_list_audit(v_filter);
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create temp table listed as
  select x from jsonb_array_elements(pg_temp.seen() -> 'rows') as x where x ->> 'action' = 'moderation.remove_content';
select is((select (x ->> 'withheld')::boolean from listed), true, 'withheld from the reporting admin');
select is((select coalesce(x ->> 'actor', x ->> 'reason') from listed), null, 'no name and no reason');

-- With no report listed, another admin reads who decided it: the row is matched to its decision, not merely hidden.
update public.profiles set avatar_path = id::text || '/0a000000-0000-4000-8000-000000000002.jpg'
where id = pg_temp.uid('U-REQ');
select pg_temp.remove('MOD', 'U-REQ') as ignored \gset
select is((select (x ->> 'withheld') || ' ' || (x -> 'actor' ->> 'user_id')
  from jsonb_array_elements(pg_temp.seen('U-REQ') -> 'rows') as x
  where x ->> 'action' = 'moderation.remove_content'), 'false ' || pg_temp.uid('MOD')::text, 'another admin reads it whole');

select * from finish();
rollback;
