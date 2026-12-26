-- B72 (design x3-pricing-impact §5.1, 06 §9.14): the console's Impact USJ block. admin_stats gives exactly what the app
-- shows, USJ's published totals of this semester and the day they run to, and no period or campus changes them.
-- Fictitious rows; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(6);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.campus(p_code text) returns uuid
language sql stable as $$ select c.id from public.campuses as c where c.code = p_code $$;
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, false, false);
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
create function pg_temp.impact(p_campus text default null) returns jsonb
language sql as $$
  select pg_temp.run_as('MOD', format('select public.admin_stats(%L, %L, %L)', '2031-03-01', '2031-03-31',
    pg_temp.campus(p_campus))) -> 'impact'
$$;
create function pg_temp.since() returns date language sql as $$
  select private.semester_start((now() at time zone 'Asia/Beirut')::date) $$;

update public.app_settings set value = 'true' where key = 'features.admin_stats';
select is(pg_temp.impact(), 'null'::jsonb, 'pricing off: no Impact block');

update public.app_settings set value = 'true' where key = 'features.pricing';
delete from private.impact_steps;
select is(pg_temp.impact(), jsonb_build_object('since', pg_temp.since(), 'through', null, 'totals', null),
  'before the first step there is no figure, only the semester');

update public.impact_records set occurred_on = (now() at time zone 'Asia/Beirut')::date, created_at = now() - interval '3 days';
insert into private.impact_steps (semester, closed_through)
values (pg_temp.since(), greatest(pg_temp.since(), (now() at time zone 'Asia/Beirut')::date - 1));
select isnt(pg_temp.impact() -> 'totals', 'null'::jsonb, 'a closed step gives totals');
select is(pg_temp.impact() -> 'totals', private.impact_community(now()), 'the very ones the app reads');
select is(pg_temp.impact() ->> 'through',
  greatest(pg_temp.since(), (now() at time zone 'Asia/Beirut')::date - 1)::text, 'up to the closed day');
select is(pg_temp.impact('CST'), pg_temp.impact(), 'a picked campus and a period change nothing');

select * from finish();
rollback;
