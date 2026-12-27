-- B77 (X4; the student, 27 Dec 2026): a member reads only their own totals, never single ratings. No client role reads
-- public.ratings any more (rows go in through submit_rating; totals come from get_my_rating_summary and the card
-- reads), and the tags of a member's own summary wait for ratings.min_for_average, as the average does.
drop policy ratings_select on public.ratings;
revoke select on public.ratings from authenticated;

-- replaces: public.get_my_rating_summary 20261225347800
create or replace function public.get_my_rating_summary() returns jsonb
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
      -- As the average: below the minimum the tags would be one person's rating.
      'tags', case when pp.rating_count >= v_min then coalesce((
        select jsonb_object_agg(s.tag, s.n)
        from (select t.tag, count(*) as n from public.ratings as r cross join unnest(r.tags) as t(tag)
              where r.ratee_id = v_uid and r.revealed_at is not null group by t.tag) as s), '{}'::jsonb)
        else '{}'::jsonb end,
      'reliability', private.reliability_counts(v_uid, now()))
    from public.profile_private as pp
    where pp.user_id = v_uid);
end;
$$;
revoke all on function public.get_my_rating_summary() from public, anon, authenticated, service_role;
grant execute on function public.get_my_rating_summary() to authenticated;
comment on function public.get_my_rating_summary() is
  '05 M49: the caller''s own rating average and tag counts, both from the minimum count, and reliability counts (features.ratings).';
