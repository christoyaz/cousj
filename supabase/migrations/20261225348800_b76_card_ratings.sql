-- B76 (05 M35; 02 §7.1; 03 §3.13, §3.14): another member's card carries their reliability counts and their average,
-- behind features.ratings (off). The average others see is a copy that moves only when at least three more revealed
-- ratings exist than it covers: three or more move it together, so a member who looks before and after cannot read
-- one person's stars. The member's own summary and the staff detail stay live.
-- replaces: private.refresh_rating 20261225347300
-- replaces: public.get_person_card 20261128120000
alter table public.profile_private
  add column public_rating_avg numeric(3, 2),
  add column public_rating_count integer not null default 0
    constraint profile_private_public_rating_count_chk check (public_rating_count >= 0);

-- Ratings revealed before this migration, in whole groups of three, oldest first.
update public.profile_private as pp set public_rating_count = g.n, public_rating_avg = g.avg
from (
  select x.ratee_id, count(*)::integer as n, round(avg(x.stars), 2) as avg
  from (
    select r.ratee_id, r.stars,
      row_number() over (partition by r.ratee_id order by r.revealed_at, r.id) as k,
      count(*) over (partition by r.ratee_id) as total
    from public.ratings as r
    where r.revealed_at is not null and r.ratee_id is not null) as x
  where x.k <= x.total / 3 * 3
  group by x.ratee_id) as g
where pp.user_id = g.ratee_id;

create or replace function private.refresh_rating(p_uid uuid) returns void
language sql volatile set search_path = ''
as $$
  update public.profile_private as pp set rating_count = a.n, rating_avg = a.avg,
    public_rating_count = case when a.n >= pp.public_rating_count + 3 then a.n else pp.public_rating_count end,
    public_rating_avg = case when a.n >= pp.public_rating_count + 3 then a.avg else pp.public_rating_avg end
  from (select count(*)::integer as n, round(avg(r.stars), 2) as avg from public.ratings as r
    where r.ratee_id = p_uid and r.revealed_at is not null) as a
  where pp.user_id = p_uid;
$$;
revoke all on function private.refresh_rating(uuid) from public, anon, authenticated, service_role;

-- What a card says of a member's ratings and reliability: nothing while the extra is off. Never the tags.
create function private.card_ratings(p_uid uuid, p_now timestamptz) returns jsonb
language sql stable set search_path = ''
as $$
  select case when not private.feature('ratings') then '{}'::jsonb else jsonb_build_object(
    'reliability', private.reliability_counts(p_uid, p_now),
    'rating', (select case
        when pp.public_rating_count >= (private.setting('ratings.min_for_average') #>> '{}')::integer
        then jsonb_build_object('average', pp.public_rating_avg, 'count', pp.public_rating_count) end
      from public.profile_private as pp where pp.user_id = p_uid)) end;
$$;
revoke all on function private.card_ratings(uuid, timestamptz) from public, anon, authenticated, service_role;

create or replace function public.get_person_card(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.profiles;
begin
  perform private.assert_active_member(v_uid);
  if private.in_ride_context(v_uid, p_user_id) then
    select * into v from public.profiles as p where p.id = p_user_id;
  end if;
  if v.id is null then
    raise exception using errcode = 'PT404', message = 'not_found', hint = 'errors.not_found';
  end if;
  return jsonb_build_object(
    'id', v.id,
    'first_name', v.first_name,
    'last_name', v.last_name,
    'verified', private.is_verified(v.id),
    'faculty', (select jsonb_build_object('code', f.code, 'name', f.name)
                from public.faculties as f where f.code = v.faculty_code),
    'is_demo', v.is_demo
  ) || private.card_ratings(v.id, now());
end;
$$;
revoke all on function public.get_person_card(uuid) from public, anon, service_role;
grant execute on function public.get_person_card(uuid) to authenticated;
comment on function public.get_person_card(uuid) is
  'B26 and B76, 05 M35: another member''s person card inside the caller''s ride context, else not_found; with features.ratings, their reliability counts and their average over groups of at least three revealed ratings.';
