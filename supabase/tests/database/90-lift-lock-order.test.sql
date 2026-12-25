-- B43 part 5d, design 03 §1.8: admin_lift_sanction takes the member's series (FOR NO KEY UPDATE, id order) before it locks the member's
-- profile row, the order a deletion takes them (series, then the profile it deletes): the other way round, the two deadlock. The test
-- puts a wrapper in front of private.sanction_target (the first thing a suspension's lift does that locks the profile row, p_lock true)
-- which reads the row lock modes of public.trip_series at that moment (pgrowlocks, created and rolled back here), then runs the real one;
-- admin_apply_sanction (a new suspension) is checked the same way, so that the lift and the sanction take the series in the same order.
-- The ban path shares the one lock statement, placed before both branches (a ban's profile lock is a plain statement a single session
-- cannot observe). Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(7);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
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
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- U-DRV is suspended for 7 days (written directly, so that nothing locks their series before the lift does), then the suspension is lifted.
create function pg_temp.flip(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
create temp table suspension as select gen_random_uuid() as id;
grant select on suspension to public;
select pg_temp.flip($q$ insert into public.moderation_actions (id, target_user_id, moderator_id, action, starts_at, ends_at, suspend_days, reason)
  select s.id, pg_temp.uid('U-DRV'), pg_temp.uid('MOD'), 'suspend', now() - interval '1 day', now() + interval '6 days', 7, 'Repeated rude messages.'
  from suspension as s $q$);
select pg_temp.flip($q$ update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '6 days'
  where user_id = pg_temp.uid('U-DRV') $q$);
select isnt((select id from suspension), null, 'the suspension of U-DRV is on file');

create extension pgrowlocks with schema extensions;
create temp table series_modes (modes text[] not null);
insert into series_modes select r.modes from extensions.pgrowlocks('public.trip_series') as r;
create temp table baseline as select * from series_modes;
delete from series_modes;
grant all on series_modes to public;
alter function private.sanction_target(uuid, uuid, boolean) rename to sanction_target_real;
create function private.sanction_target(p_actor uuid, p_user_id uuid, p_lock boolean) returns void
language plpgsql volatile set search_path = ''
as $$
begin
  if p_lock then
    insert into pg_temp.series_modes
      select r.modes from extensions.pgrowlocks('public.trip_series') as r;
  end if;
  perform private.sanction_target_real(p_actor, p_user_id, p_lock);
end;
$$;

select is((select count(*) from baseline as m where m.modes && array['For No Key Update', 'No Key Update', 'For Update']), 0::bigint,
  'before the lift nothing holds the series row beyond the fixtures'' key share');
savepoint apply;
-- A new suspension of the same member (the lift comes next; this runs first so that no earlier statement holds their series row).
select is(pg_temp.run_as('MOD', format('select public.admin_apply_sanction(%L::uuid, %L, %L, null, ''{}''::uuid[], null, ''other'')',
  pg_temp.uid('U-DRV'), 'suspend_7d', 'Repeated rude messages, a second time.')) ->> 'action', 'suspend_7d', 'a second suspension is applied');
select ok(exists (select 1 from series_modes as m where m.modes && array['For No Key Update', 'No Key Update']),
  'and held the series row FOR NO KEY UPDATE before it locked the profile row');
rollback to savepoint apply;
delete from series_modes;

select is(pg_temp.run_as('MOD', format('select public.admin_lift_sanction(%L::uuid, %L)', (select id from suspension),
  'The appeal was upheld, so lifted.')) ->> 'lifts_action_id', (select id::text from suspension), 'the suspension is lifted');
select ok(exists (select 1 from series_modes as m where m.modes && array['For No Key Update', 'No Key Update']),
  'the member''s series row was held FOR NO KEY UPDATE when the profile row was locked');
select is((select count(*) from series_modes as m where m.modes @> array['For Update']), 0::bigint,
  'and not FOR UPDATE, which would deadlock with a driver''s cancel of a weekly trip');

select * from finish();
rollback;
