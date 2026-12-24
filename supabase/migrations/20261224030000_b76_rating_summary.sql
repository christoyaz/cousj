-- B76 part 1 (X4; 02 §6.8.1 counting rule, 05 M49): the reliability counts and the caller's own summary, behind
-- features.ratings (off). The counts stay private: ride cards get them through their own read models later.

-- Confirmed marks inside reliability.window. Drivers count distinct trips per kind (three passengers reporting one
-- missed trip are one no-show); passengers count rows.
create function private.reliability_counts(p_uid uuid, p_now timestamptz) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'late_cancellations', count(distinct e.trip_id) filter (where e.role = 'driver' and e.kind = 'late_cancel')
      + count(*) filter (where e.role = 'passenger' and e.kind = 'late_cancel'),
    'no_shows', count(distinct e.trip_id) filter (where e.role = 'driver' and e.kind = 'no_show')
      + count(*) filter (where e.role = 'passenger' and e.kind = 'no_show'),
    'late_arrivals', count(distinct e.trip_id) filter (where e.role = 'driver' and e.kind = 'late_arrival')
      + count(*) filter (where e.role = 'passenger' and e.kind = 'late_arrival'))
  from public.reliability_events as e
  where e.user_id = p_uid and e.status = 'confirmed'
    and e.created_at >= p_now - make_interval(months => (private.setting('reliability.window') #>> '{}')::integer);
$$;
revoke all on function private.reliability_counts(uuid, timestamptz) from public, anon, authenticated, service_role;

-- 05 M49: null while the extra is off. The tags come from revealed ratings only.
create function public.get_my_rating_summary() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_min integer;
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('ratings') then
    return null;
  end if;
  v_min := (private.setting('ratings.min_for_average') #>> '{}')::integer;
  return (
    select jsonb_build_object(
      'average', case when pp.rating_count >= v_min then pp.rating_avg end,
      'count', pp.rating_count,
      'min_for_average', v_min,
      'tags', coalesce((
        select jsonb_object_agg(s.tag, s.n)
        from (select t.tag, count(*) as n from public.ratings as r cross join unnest(r.tags) as t(tag)
              where r.ratee_id = v_uid and r.revealed_at is not null group by t.tag) as s), '{}'::jsonb),
      'reliability', private.reliability_counts(v_uid, now()))
    from public.profile_private as pp
    where pp.user_id = v_uid);
end;
$$;
revoke all on function public.get_my_rating_summary() from public, anon, authenticated, service_role;
grant execute on function public.get_my_rating_summary() to authenticated;
comment on function public.get_my_rating_summary() is
  '05 M49: the caller''s own rating average, tag counts and reliability counts (features.ratings).';
