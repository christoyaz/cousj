-- B58: profile photos get their own switch, features.photos, so turning cars on (features.vehicles) does not open
-- photo upload or photo links while the app has no photo screens. Seeded off. Removing a photo, by its owner or a
-- moderator, needs neither switch. Forward-only.
insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
values ('features.photos', 'false', '{"type":"boolean"}', 'member', false, 'features', 'X1',
  'settings.features.photos.help');

create function private.assert_photos_on() returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.feature('photos') then
    perform private.invalid_input('photos', 'not_available');
  end if;
end;
$$;
revoke all on function private.assert_photos_on() from public, anon, authenticated, service_role;
comment on function private.assert_photos_on() is 'B58: refuses while features.photos is off.';

-- replaces: public.begin_photo_upload 20261225360300
create or replace function public.begin_photo_upload() returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  perform private.assert_active_member(v_uid);
  -- A leaving member never sets a new photo, also while a trip of theirs is still running.
  if exists (select 1 from public.profile_private as pp where pp.user_id = v_uid
    and pp.deletion_requested_at is not null) then
    raise exception using errcode = 'PT403', message = 'account_inactive',
      detail = json_build_object('reason', 'deletion_scheduled')::text, hint = 'errors.account_inactive';
  end if;
  perform private.assert_photos_on();
  perform private.rl_hit('media_upload', v_uid::text,
    (private.setting('limits.uploads_per_day') #>> '{}')::integer, interval '1 day');
  return v_uid;
end;
$$;
revoke all on function public.begin_photo_upload() from public, anon, service_role;
grant execute on function public.begin_photo_upload() to authenticated;
comment on function public.begin_photo_upload() is 'B58, review-log X1-8: may the caller upload a photo now; its folder.';

-- replaces: svc.set_avatar 20261225360300
create or replace function svc.set_avatar(p_uid uuid, p_path text) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  -- Locked before the checks, so a change still committing is seen by them: a ban, a suspension or a deletion
  -- request writes profile_private, a removal writes profiles. This order is svc.delete_account's.
  perform 1 from public.profile_private as pp where pp.user_id = p_uid for share;
  perform 1 from public.profiles as p where p.id = p_uid for no key update;
  perform private.assert_active_member(p_uid);
  -- A leaving member never sets a new photo, also while a trip of theirs is still running.
  if exists (select 1 from public.profile_private as pp where pp.user_id = p_uid
    and pp.deletion_requested_at is not null) then
    raise exception using errcode = 'PT403', message = 'account_inactive',
      detail = json_build_object('reason', 'deletion_scheduled')::text, hint = 'errors.account_inactive';
  end if;
  perform private.assert_photos_on();
  if p_path is null or p_path !~ ('^' || p_uid::text
    || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') then
    perform private.invalid_input('path', 'format');
  end if;
  -- A queued object is on its way out: while its row is queued, a late or repeated call never makes it the photo
  -- again.
  if exists (select 1 from private.storage_deletions as d where d.bucket = 'avatars' and d.path = p_path) then
    perform private.invalid_input('path', 'format');
  end if;
  update public.profiles as p set avatar_path = p_path where p.id = p_uid;
  return true;
end;
$$;
revoke all on function svc.set_avatar(uuid, text) from public, anon, authenticated;
grant execute on function svc.set_avatar(uuid, text) to service_role;
comment on function svc.set_avatar(uuid, text) is 'B58, review-log X1-8: the stored object becomes the member''s photo.';

-- replaces: public.get_photo_path 20261225361200
create or replace function public.get_photo_path(p_member_id uuid, p_trip_id uuid default null) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_path text;
begin
  -- X1-9: a suspended caller reads not_found too, unlike the usual account_inactive.
  if not private.is_active_member(v_uid) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'member_id')::text, hint = 'errors.not_found';
  end if;
  perform private.assert_photos_on();
  perform private.rl_hit('media_url', v_uid::text,
    (private.setting('limits.search_per_10min') #>> '{}')::integer, interval '10 minutes');
  perform private.rl_hit('media_url', v_uid::text,
    (private.setting('limits.search_per_day') #>> '{}')::integer, interval '1 day');
  select p.avatar_path into v_path from public.profiles as p
  where p.id = p_member_id
    and (private.in_ride_context(v_uid, p.id)
      or (private.trip_open_to(p_trip_id, v_uid)
        and exists (select 1 from public.trips as t where t.id = p_trip_id and t.driver_id = p.id)));
  return v_path;
end;
$$;
revoke all on function public.get_photo_path(uuid, uuid) from public, anon, service_role;
grant execute on function public.get_photo_path(uuid, uuid) to authenticated;
comment on function public.get_photo_path(uuid, uuid) is
  'B58, review-log X1-9: the name of a photo the caller may see, for get-media-url; anything else is null.';
