-- B58, review-log X1-9: get_my_profile and get_person_card say whether the member has a photo (has_photo), false
-- while features.photos is off. The object's name never leaves the server: the app asks get-media-url for a link.
-- Signatures and grants unchanged; a key added to each answer, which older builds ignore.
-- replaces: public.get_my_profile 20261128120000
-- replaces: public.get_person_card 20261225348800

create or replace function public.get_my_profile() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.profiles;
begin
  perform private.assert_not_deleted(v_uid);
  select * into v from public.profiles as p where p.id = v_uid;
  return jsonb_build_object(
    'id', v.id,
    'first_name', v.first_name,
    'last_name', v.last_name,
    'email', (select l.email from private.identity_links as l where l.user_id = v_uid),
    'verified', private.is_verified(v_uid),
    'faculty', (select jsonb_build_object('code', f.code, 'name', f.name)
                from public.faculties as f where f.code = v.faculty_code),
    'home_campus_id', v.home_campus_id,
    'is_demo', v.is_demo,
    'has_photo', private.feature('photos') and v.avatar_path is not null
  );
end;
$$;
revoke all on function public.get_my_profile() from public, anon, service_role;
grant execute on function public.get_my_profile() to authenticated;
comment on function public.get_my_profile() is
  'B26, 05 M15 and M44: the caller''s own profile, its own e-mail and its Verified mark as a boolean.';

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
    'is_demo', v.is_demo,
    'has_photo', private.feature('photos') and v.avatar_path is not null
  ) || private.card_ratings(v.id, now());
end;
$$;
revoke all on function public.get_person_card(uuid) from public, anon, service_role;
grant execute on function public.get_person_card(uuid) to authenticated;
comment on function public.get_person_card(uuid) is
  'B26 and B76, 05 M35: another member''s person card inside the caller''s ride context, else not_found; with features.ratings, their reliability counts and their average over groups of at least three revealed ratings.';
