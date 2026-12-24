-- B30, get_search_time_window (design 04 §2.5: the search answers with the time window it searched; 03 §4.4): the
-- minutes each side of the asked time that search_trips uses, the setting match.time_window_min, which members
-- cannot read from the table (02 §6.11.8: match.* is staff). Who may call it is the generated matrix
-- (supabase/tests/rpc/get_search_time_window.test.sql); this file proves the rule. Everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(4);
set local search_path = "$user", public, extensions;

-- What a persona's get_search_time_window returns (the call rolled back).
create function pg_temp.window_of(p_code text) returns integer
language plpgsql as $$
declare
  v integer;
  v_text text;
begin
  begin
    perform tests.authenticate_as(p_code);
    v := public.get_search_time_window();
    raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
  exception when sqlstate 'P0099' then
    get stacked diagnostics v_text = pg_exception_detail;
    v := v_text::integer;
  end;
  return v;
end;
$$;

select is(pg_temp.window_of('U-DRV'), 30, 'the default window is 30 minutes each side');

update public.app_settings set value = '45' where key = 'match.time_window_min';
select is(pg_temp.window_of('U-DRV'), 45, 'a changed setting is what is answered, as search_trips would use it');

select is((select s.visibility::text from public.app_settings as s where s.key = 'match.time_window_min'), 'staff',
  'the setting stays staff: only this one number leaves through the function');
select ok(not has_function_privilege('anon', 'public.get_search_time_window()', 'execute'), 'anon holds no EXECUTE');

select * from finish();
rollback;
