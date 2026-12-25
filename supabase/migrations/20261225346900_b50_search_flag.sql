-- B50 (design 08 V-10, §14.2 and A09): the search monitoring flag. A member whose searches in one Beirut day pass
-- limits.search_flag_per_day (default 150; the two searches together can reach 600 a day, 400 + 200 at their own caps)
-- is listed for a moderator to look at.
-- Counts only. search_trips and search_passenger_requests already count their calls in the daily rate-limit counters
-- (private.rate_limit_counters: the action, the member, the day and the hits, nothing about what was searched), so the
-- flag reads those counters and adds no table, no column and no log: no search text, place or coordinate is stored.
-- admin_list_search_flags(p_day) answers {day, threshold, total, rows [{user_id, display_name, searches}]}: the members
-- strictly above the threshold on that Beirut day (default today, at most 2 days back, never the future: the nightly
-- purge deletes a counter 48 hours after its day ends, so an older day would answer "nobody" and look clean), the
-- searches of both kinds added, most first, at most 50 rows (total says how many are flagged). A moderator and an admin
-- read it, with MFA; the caller is left out of the list (06 R-11).
-- Each read is one audit row, search_flag.view, with the day and the ids of the rows returned (as admin_search_users
-- writes user.search): the list shows names, and the notice tells members that only the lists of reports and
-- disagreements are read without a record (decided with the PC manager, Fri 25 Dec 2026).
-- The setting's minimum is 50 (06 AC-16): a threshold of 1 would list up to 50 active members by name every day.
-- The audit catalogue gains the action; it is appended to what the function holds, never replaced.
-- Forward-only.

insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
values ('limits.search_flag_per_day', '150', '{"type":"integer","minimum":50,"maximum":1000000}', 'staff', true, 'limits', 'Core',
  'settings.limits.search_flag_per_day.help');

-- Appended to whatever the function holds when this runs, as 20261225335700 does.
do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || '{
      "search_flag.view": {"fields": ["day", "result_ids"], "reason": false}
    }'::jsonb)::text));
end;
$migration$;

create function public.admin_list_search_flags(p_day date default null) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_caller constant uuid := private.require_staff('moderator');
  v_today constant date := (now() at time zone 'Asia/Beirut')::date;
  v_day constant date := coalesce(p_day, v_today);
  v_threshold constant integer := (private.setting('limits.search_flag_per_day') #>> '{}')::integer;
  v_start timestamptz;
  v_total integer;
  v_rows jsonb;
begin
  if v_day > v_today or v_day < v_today - 2 then
    perform private.invalid_input('day', 'range');
  end if;
  -- The window rl_hit keeps for a one-day limit: the Beirut midnight that starts that day.
  v_start := v_day::timestamp at time zone 'Asia/Beirut';
  with flagged as (
    select c.subject::uuid as user_id, sum(c.hits)::integer as searches
    from private.rate_limit_counters as c
    where c.action in ('search_trips@86400', 'search_passenger_requests@86400')
      and c.window_start = v_start
      and c.subject <> v_caller::text
    group by c.subject
    having sum(c.hits) > v_threshold
  ), numbered as (
    select f.user_id, f.searches, p.first_name || ' ' || p.last_name as display_name,
      row_number() over (order by f.searches desc, f.user_id) as n
    from flagged as f
    left join public.profiles as p on p.id = f.user_id
  )
  select count(*)::integer,
    coalesce(jsonb_agg(jsonb_build_object('user_id', x.user_id, 'display_name', x.display_name, 'searches', x.searches)
      order by x.n) filter (where x.n <= 50), '[]'::jsonb)
  into v_total, v_rows
  from numbered as x;
  -- One row per read, after the answer is known and only for an answer that is given: the day and the ids it lists.
  perform private.audit(v_caller, 'search_flag.view', 'search_flag', v_caller::text,
    jsonb_build_object('day', v_day::text,
      'result_ids', (select coalesce(jsonb_agg(e -> 'user_id' order by o), '[]'::jsonb)
        from jsonb_array_elements(v_rows) with ordinality as t (e, o))));
  return jsonb_build_object('day', v_day, 'threshold', v_threshold, 'total', v_total, 'rows', v_rows);
end;
$$;
revoke all on function public.admin_list_search_flags(date) from public, anon, service_role;
grant execute on function public.admin_list_search_flags(date) to authenticated;
comment on function public.admin_list_search_flags(date) is
  'The search flag (08 V-10): a moderator or admin with MFA lists the members whose searches in one Beirut day (default today, at most 2 days back, as long as the counters are kept) are above limits.search_flag_per_day, most first, at most 50 rows with the total; counts only, read from the daily rate-limit counters, no search text, place or coordinate; the caller is left out; each read is audited as search_flag.view with the day and the ids returned.';
