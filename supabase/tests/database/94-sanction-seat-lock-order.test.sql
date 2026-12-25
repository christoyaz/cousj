-- B37 part 8h, design 03 §1.8: admin_apply_sanction takes the series where the member holds a live standing seat (FOR NO KEY UPDATE,
-- level 2) before it locks the member's profile row and the named reports, the order a member's deletion (series, then the profile it
-- deletes) and a security cancel (series, then the reports) take them: the other way round, they deadlock. As test 90 does for the
-- lift, a wrapper in front of private.sanction_target (the first statement of a suspension that locks the profile row, p_lock true)
-- reads the row lock modes of public.trip_series at that moment (pgrowlocks, created and rolled back here), then runs the real one.
-- MOD suspends U-ACC, whose standing seat SB1 is on S1, a series driven by U-DRV: only the seats' predicate can have locked it.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(4);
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

create extension pgrowlocks with schema extensions;
create temp table series_modes (modes text[] not null);
create temp table baseline as select r.modes from extensions.pgrowlocks('public.trip_series') as r;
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
  'before the sanction nothing holds a series row beyond the fixtures'' key share');
select is(pg_temp.run_as('MOD', format('select public.admin_apply_sanction(%L::uuid, %L, %L, null, ''{}''::uuid[], null, ''other'')',
  pg_temp.uid('U-ACC'), 'suspend_7d', 'Repeated rude messages from a passenger.')) ->> 'action', 'suspend_7d',
  'a passenger with a standing seat is suspended');
select ok(exists (select 1 from series_modes as m where m.modes && array['For No Key Update', 'No Key Update']),
  'the series of the passenger''s seat was held FOR NO KEY UPDATE when the profile row was locked');
select is((select count(*) from series_modes as m where m.modes @> array['For Update']), 0::bigint,
  'and not FOR UPDATE, which would deadlock with a driver''s cancel of a weekly trip');

select * from finish();
rollback;
