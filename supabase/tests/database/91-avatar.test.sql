-- B58, review-log X1-8, X1-10 (08 §6.9): the photo's server side. The private bucket, the path svc.set_avatar takes
-- (the member's own folder only), Remove photo, the daily upload limit, and the queue that every replaced, removed
-- or deleted photo's object goes to. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(35);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;
-- A photo's object name in p_code's folder.
create function pg_temp.path(p_code text, p_n int) returns text
language sql stable as $$
  select pg_temp.uid(p_code)::text || '/0a000000-0000-4000-8000-' || lpad(p_n::text, 12, '0') || '.jpg'
$$;
-- The error's message of a statement run as the owner, or 'ok'.
create function pg_temp.try(p_sql text) returns text
language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlerrm;
end;
$$;
create function pg_temp.set_photo(p_code text, p_path text) returns text
language sql volatile as $$
  select pg_temp.try(format('select svc.set_avatar(%L, %L)', pg_temp.uid(p_code), p_path))
$$;
create function pg_temp.begin_upload(p_code text) returns text
language plpgsql as $$
declare
  v text;
begin
  perform tests.authenticate_as(p_code);
  begin
    perform public.begin_photo_upload();
    v := 'ok';
  exception when others then
    v := sqlerrm;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.remove(p_code text) returns text
language plpgsql as $$
declare
  v text;
begin
  perform tests.authenticate_as(p_code);
  begin
    perform public.remove_avatar();
    v := 'ok';
  exception when others then
    v := sqlerrm;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.queued() returns text[]
language sql stable as $$
  select coalesce(array_agg(d.path order by d.id), '{}') from private.storage_deletions as d
  where d.bucket = 'avatars' and d.path not like '00000000-%'
$$;
create function pg_temp.photo(p_code text) returns text
language sql stable as $$
  select p.avatar_path from public.profiles as p where p.id = pg_temp.uid(p_code)
$$;

select is((select row(b.public, b.file_size_limit, b.allowed_mime_types)::text from storage.buckets as b
  where b.id = 'avatars'), row(false, 2097152::bigint, array['image/jpeg'])::text, 'a private JPEG bucket of 2 MB');
select is((select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
  and (qual like '%avatars%' or with_check like '%avatars%')), 0::bigint, 'no client policy on its objects');
select ok(not has_column_privilege('authenticated', 'public.profiles', 'avatar_path', 'select'),
  'no client reads the object name');

-- 1. Off: nothing is uploaded or set.
select is(pg_temp.begin_upload('U-ACC'), 'invalid_input', 'off: no upload');
select is(pg_temp.set_photo('U-ACC', pg_temp.path('U-ACC', 1)), 'invalid_input', 'off: no photo');
update public.app_settings set value = 'true' where key = 'features.vehicles';
select is(pg_temp.begin_upload('U-ACC'), 'invalid_input', 'cars on does not open photo upload');
select is(pg_temp.set_photo('U-ACC', pg_temp.path('U-ACC', 1)), 'invalid_input', 'nor the photo itself');

update public.app_settings set value = 'true' where key = 'features.photos';
-- 2. Upload and set.
select is(pg_temp.begin_upload('U-ACC'), 'ok', 'an active member may upload');
select is(pg_temp.begin_upload('U-SUS'), 'account_inactive', 'a suspended one may not');
select is(pg_temp.set_photo('U-ACC', pg_temp.path('U-DRV', 1)), 'invalid_input', 'never a path in another folder');
select is(pg_temp.set_photo('U-ACC', pg_temp.uid('U-ACC')::text || '/../x.jpg'), 'invalid_input', 'nor an odd name');
select is(pg_temp.set_photo('U-ACC', pg_temp.path('U-ACC', 1)), 'ok', 'their own photo');
select is(pg_temp.set_photo('U-ACC', pg_temp.path('U-ACC', 2)), 'ok', 'replaced');
select is(pg_temp.queued(), array[pg_temp.path('U-ACC', 1)], 'the old object is queued for deletion');

-- 3. Remove.
select is(pg_temp.remove('U-ACC'), 'ok', 'Remove photo');
select is(pg_temp.photo('U-ACC'), null, 'the name is cleared at once');
select is(pg_temp.queued(), array[pg_temp.path('U-ACC', 1), pg_temp.path('U-ACC', 2)], 'and the object queued');
select is(pg_temp.remove('U-ACC'), 'ok', 'a repeat changes nothing');
select is(cardinality(pg_temp.queued()), 2, 'and queues nothing');
update public.app_settings set value = 'false' where key = 'features.photos';
select is(pg_temp.remove('U-ACC'), 'ok', 'a photo can be removed even with the extra off');
update public.app_settings set value = 'true' where key = 'features.photos';

-- X1-8: an object already on its way out never becomes a photo again.
select is(pg_temp.set_photo('U-ACC', pg_temp.path('U-ACC', 1)), 'invalid_input', 'a queued object is never set again');

-- Remove photo is a privacy action: a suspension, a ban or a scheduled deletion does not block it.
select is(pg_temp.set_photo('U-ACC', pg_temp.path('U-ACC', 3)), 'ok', 'a new photo');
update public.profile_private set account_status = 'banned' where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.remove('U-ACC'), 'ok', 'a banned member removes their photo');
select is(pg_temp.set_photo('U-ACC', pg_temp.path('U-ACC', 5)), 'account_inactive', 'and never sets a new one');
update public.profile_private set account_status = 'active' where user_id = pg_temp.uid('U-ACC');
update public.profiles set avatar_path = pg_temp.path('U-SUS', 6) where id = pg_temp.uid('U-SUS');
select is(pg_temp.remove('U-SUS'), 'ok', 'a suspended member removes their photo');
select is(pg_temp.photo('U-SUS'), null, 'and it is gone');
select is(pg_temp.set_photo('U-SUS', pg_temp.path('U-SUS', 7)), 'account_inactive', 'and never sets a new one either');
update public.profile_private set account_status = 'active', deletion_requested_at = now()
where user_id = pg_temp.uid('U-ACC');
update public.profiles set avatar_path = pg_temp.path('U-ACC', 4) where id = pg_temp.uid('U-ACC');
select is(pg_temp.remove('U-ACC'), 'ok', 'so does one whose deletion is scheduled');
select is(pg_temp.photo('U-ACC'), null, 'and the name is gone');
select is(pg_temp.set_photo('U-ACC', pg_temp.path('U-ACC', 8)), 'account_inactive', 'nor does a leaving member set one');
update public.profile_private set deletion_requested_at = null where user_id = pg_temp.uid('U-ACC');

-- A leaving member never sets a new photo, also while a trip of theirs is still running (03 §1.2's trip-day calls).
update public.trips set status = 'in_progress', started_at = now()
where id = (select t.id from public.trips as t where t.driver_id = pg_temp.uid('U-DRV') and t.status = 'scheduled'
  order by t.id limit 1);
update public.profile_private set deletion_requested_at = now() where user_id = pg_temp.uid('U-DRV');
select is((select count(*) from private.running_trips(pg_temp.uid('U-DRV'))), 1::bigint, 'their trip is running');
select is(pg_temp.begin_upload('U-DRV'), 'account_inactive', 'no upload for them');
select is(pg_temp.set_photo('U-DRV', pg_temp.path('U-DRV', 9)), 'account_inactive', 'and no new photo');
update public.profile_private set deletion_requested_at = null where user_id = pg_temp.uid('U-DRV');

-- 4. The daily limit (limits.uploads_per_day, 08 §14.2). A deleted account's photo: 83-delete-account.
update public.app_settings set value = '2' where key = 'limits.uploads_per_day';
select is(pg_temp.begin_upload('U-ACC'), 'ok', 'the second upload of the day');
select is(pg_temp.begin_upload('U-ACC'), 'rate_limited', 'and no third');

select * from finish();
rollback;
