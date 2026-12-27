-- B58, review-log X1-8: what media-upload calls (ADR 0035). Nothing on the server called svc.avatar_upload_begin
-- yet, so it goes rather than stays beside its replacement.
-- replaces: svc.set_avatar 20261225354800

-- media-upload asks with the member's own token before it reads the picture, so PostgREST checks the token: the extra
-- is on, the member active and not leaving, the day's limit not met. Returns the member's id, the photo's folder.
drop function svc.avatar_upload_begin(uuid);

create function public.begin_photo_upload() returns uuid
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
  perform private.assert_vehicles_on();
  perform private.rl_hit('media_upload', v_uid::text,
    (private.setting('limits.uploads_per_day') #>> '{}')::integer, interval '1 day');
  return v_uid;
end;
$$;
revoke all on function public.begin_photo_upload() from public, anon, service_role;
grant execute on function public.begin_photo_upload() to authenticated;
comment on function public.begin_photo_upload() is 'B58, review-log X1-8: may the caller upload a photo now; its folder.';

-- The same function as before, now answering true: PostgREST answers a void call with no body, which the server's
-- own call helper does not read. A changed return type needs a drop.
drop function svc.set_avatar(uuid, text);

create function svc.set_avatar(p_uid uuid, p_path text) returns boolean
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
  perform private.assert_vehicles_on();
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
