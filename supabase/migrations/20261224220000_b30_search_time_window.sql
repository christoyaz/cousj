-- B30 (design 04 §2.5, 03 §4.4): the results page names the time window that was searched. search_trips takes it
-- from match.time_window_min, a staff setting (02 §6.11.8), so a member cannot read it from app_settings. This
-- answers that one number, in minutes each side of the asked time, to whoever may search. search_trips is unchanged.
create function public.get_search_time_window() returns integer
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.assert_active_member((select auth.uid()));
  return (private.setting('match.time_window_min') #>> '{}')::integer;
end;
$$;
revoke all on function public.get_search_time_window() from public, anon, service_role;
grant execute on function public.get_search_time_window() to authenticated;
comment on function public.get_search_time_window() is
  'B30, 04 §2.5: the minutes each side of the asked time that search_trips searches (match.time_window_min).';
