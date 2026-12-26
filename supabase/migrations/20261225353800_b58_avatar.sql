-- B58, review-log X1-8, X1-10 (02 §7.3, 08 §6.9): the profile photo's server side. A private bucket with no client
-- policy, profiles.avatar_path (never granted to a client), the calls the Edge Function media-upload makes, Remove
-- photo, and the queue that every object no profile holds any more goes to.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

alter table public.profiles add column avatar_path text
  constraint profiles_avatar_path_chk check (split_part(avatar_path, '/', 1) = id::text);

-- 08 §14.2: photo uploads by one member in a day.
insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
values ('limits.uploads_per_day', '10', '{"type":"integer","minimum":1}', 'staff', true, 'limits', 'X1',
  'settings.limits.uploads_per_day.help');

-- Objects to delete through the Storage API (never SQL on storage.objects); a job empties it.
create table private.storage_deletions (
  id bigint generated always as identity primary key,
  bucket text not null constraint storage_deletions_bucket_chk check (bucket in ('avatars')),
  path text not null constraint storage_deletions_path_chk check (char_length(path) <= 200),
  queued_at timestamptz not null default now(),
  constraint storage_deletions_object_key unique (bucket, path)
);
alter table private.storage_deletions enable row level security;
revoke all on private.storage_deletions from public, anon, authenticated, service_role;

-- A photo replaced, removed by anyone, or gone with its profile: one place queues the object.
create function private.profiles_queue_photo() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.avatar_path is not null and (tg_op = 'DELETE' or new.avatar_path is distinct from old.avatar_path) then
    insert into private.storage_deletions (bucket, path) values ('avatars', old.avatar_path)
    on conflict (bucket, path) do nothing;
  end if;
  return null;
end;
$$;
revoke all on function private.profiles_queue_photo() from public, anon, authenticated, service_role;
create trigger profiles_queue_photo after update of avatar_path or delete on public.profiles
  for each row execute function private.profiles_queue_photo();

-- X1-8: media-upload asks before it reads the picture: the extra is on, the member active, the day's limit not met.
create function svc.avatar_upload_begin(p_uid uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.assert_active_member(p_uid);
  -- A leaving member never sets a new photo, also while a trip of theirs is still running.
  if exists (select 1 from public.profile_private as pp where pp.user_id = p_uid
    and pp.deletion_requested_at is not null) then
    raise exception using errcode = 'PT403', message = 'account_inactive',
      detail = json_build_object('reason', 'deletion_scheduled')::text, hint = 'errors.account_inactive';
  end if;
  perform private.assert_vehicles_on();
  perform private.rl_hit('media_upload', p_uid::text,
    (private.setting('limits.uploads_per_day') #>> '{}')::integer, interval '1 day');
end;
$$;
revoke all on function svc.avatar_upload_begin(uuid) from public, anon, authenticated;
grant execute on function svc.avatar_upload_begin(uuid) to service_role;
comment on function svc.avatar_upload_begin(uuid) is 'B58, review-log X1-8: may this member upload a photo now.';

-- X1-8: the stored object becomes the member's photo: only a JPEG name in the member's own folder. The member is
-- checked again, since the upload took time; a refusal leaves an object that the nightly sweep removes.
create function svc.set_avatar(p_uid uuid, p_path text) returns void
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
end;
$$;
revoke all on function svc.set_avatar(uuid, text) from public, anon, authenticated;
grant execute on function svc.set_avatar(uuid, text) to service_role;
comment on function svc.set_avatar(uuid, text) is 'B58, review-log X1-8: the stored object becomes the member''s photo.';

-- X1-10: Remove photo. Not behind the flag, and open to a suspended or banned member and to one whose deletion is
-- scheduled: taking one's own photo away is a privacy act.
create function public.remove_avatar() returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  perform private.assert_not_deleted(v_uid);
  update public.profiles as p set avatar_path = null where p.id = v_uid and p.avatar_path is not null;
end;
$$;
revoke all on function public.remove_avatar() from public, anon, service_role;
grant execute on function public.remove_avatar() to authenticated;
comment on function public.remove_avatar() is 'B58, review-log X1-10: remove the caller''s profile photo.';
