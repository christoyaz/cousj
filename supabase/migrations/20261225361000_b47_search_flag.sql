-- B47 (design 08 §9 V-10, §14.2; PT-RATE-02): the search volume flag. One new setting, the threshold, and a moderator
-- read of the members past it. Expand only.

insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
values ('limits.search_flag_per_day', '150'::jsonb, '{"type":"integer","minimum":1,"maximum":1000000}'::jsonb, 'staff',
  true, 'limits', 'Core', 'settings.limits.search_flag_per_day.help');

-- V-10 (08 §9, §14.2; PT-RATE-02): the members whose trip and pin searches in one Beirut day are more than
-- limits.search_flag_per_day, read from the rate-limit counters (kept 48 h). Counts only, never a coordinate.
create function public.admin_list_search_flags() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_threshold integer;
begin
  perform private.require_staff('moderator'); -- 06 §5.2: a live staff role, MFA and a recent SSO
  v_threshold := (private.setting('limits.search_flag_per_day') #>> '{}')::integer;
  return jsonb_build_object('threshold', v_threshold, 'members', coalesce((
    select jsonb_agg(jsonb_build_object('user_id', x.subject::uuid, 'day', x.day, 'searches', x.searches)
      order by x.day desc, x.searches desc, x.subject)
    from (
      select c.subject, (c.window_start at time zone 'Asia/Beirut')::date as day, sum(c.hits)::integer as searches
      from private.rate_limit_counters as c
      where c.action in ('search_trips@86400', 'search_passenger_requests@86400')
      group by c.subject, c.window_start
      having sum(c.hits) > v_threshold
    ) as x), '[]'::jsonb));
end;
$$;
revoke all on function public.admin_list_search_flags() from public, anon, service_role;
grant execute on function public.admin_list_search_flags() to authenticated;
comment on function public.admin_list_search_flags() is
  '08 §9 V-10, §14.2: members past limits.search_flag_per_day searches in a Beirut day; moderator or admin with MFA; user id, day and count only.';
