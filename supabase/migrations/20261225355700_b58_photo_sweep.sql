-- B58, review-log X1-10: the deletion of photos nobody holds any more. The Edge Function media-sweep removes them
-- through the Storage API (never SQL on storage.objects); a five-minute job wakes it only when something is due.
-- replaces: private.call_function 20261225349200

-- 01 §10.1: the wake's name catalogue, with media-sweep. B69's function, copied whole with the one name added.
create or replace function private.call_function(p_name text) returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_ts text;
begin
  if p_name is null or p_name not in ('notify-dispatch', 'push-receipts', 'export-sweep', 'trip-quote',
    'fuel-price-fetch', 'media-sweep') then
    raise exception using errcode = 'PT400', message = 'invalid_input',
      detail = json_build_object('field', 'name', 'rule', 'catalogue')::text, hint = 'errors.invalid_input';
  end if;
  select s.decrypted_secret into v_url from vault.decrypted_secrets as s where s.name = 'internal_functions_url';
  select s.decrypted_secret into v_secret from vault.decrypted_secrets as s where s.name = 'internal_functions_secret';
  if v_url is null or v_url !~ '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[A-Za-z0-9._~/-]*)?$'
    or v_secret is null or char_length(v_secret) < 32 then
    return null;
  end if;
  v_ts := floor(extract(epoch from pg_catalog.clock_timestamp()))::bigint::text;
  return net.http_post(
    url := rtrim(v_url, '/') || '/' || p_name,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-internal-auth',
      'v1:' || v_ts || ':' || encode(extensions.hmac(p_name || ':' || v_ts, v_secret, 'sha256'), 'hex')),
    timeout_milliseconds := 5000);
end;
$$;
-- Same privileges as b13a gave it (a replace keeps them; the statement is here for the SQL conventions check).
revoke all on function private.call_function(text) from public, anon, authenticated, service_role;

-- What to delete now: the queued names, and the objects of the bucket that no profile holds and that are over an
-- hour old (a safety net; a younger one may be an upload in flight). At most 100 a run.
create function private.photos_due(p_now timestamptz) returns setof text
language sql stable security definer set search_path = ''
as $$
  select due.path from (
    select d.path from private.storage_deletions as d where d.bucket = 'avatars'
    union
    select o.name from storage.objects as o
    where o.bucket_id = 'avatars' and o.created_at <= p_now - interval '1 hour'
  ) as due
  where not exists (select 1 from public.profiles as p where p.avatar_path = due.path)
  order by due.path
  limit 100
$$;
revoke all on function private.photos_due(timestamptz) from public, anon, authenticated, service_role;

create function svc.photo_sweep_due() returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(x), '{}'::text[]) from private.photos_due(now()) as x
$$;
revoke all on function svc.photo_sweep_due() from public, anon, authenticated;
grant execute on function svc.photo_sweep_due() to service_role;
comment on function svc.photo_sweep_due() is 'B58, review-log X1-10: the photo objects to delete now.';

-- The names the Storage API removed leave the queue; a name a profile holds is never touched.
create function svc.photo_sweep_done(p_paths text[]) returns integer
language sql volatile security definer set search_path = ''
as $$
  with gone as (
    delete from private.storage_deletions as d where d.bucket = 'avatars' and d.path = any (p_paths)
      and not exists (select 1 from public.profiles as p where p.avatar_path = d.path)
    returning 1
  )
  select count(*)::integer from gone
$$;
revoke all on function svc.photo_sweep_done(text[]) from public, anon, authenticated;
grant execute on function svc.photo_sweep_done(text[]) to service_role;
comment on function svc.photo_sweep_done(text[]) is 'B58, review-log X1-10: the names the Storage API removed leave the queue.';

-- Returns 1 when the wake was queued. A run row every time (ops-health calls a job stale without a success in three
-- periods), with `photos_overdue` when a queued name is over an hour old: the function's answer never reaches it.
create function private.job_media_sweep(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_rows integer := 0;
  v_error text;
begin
  if not exists (select 1 from private.photos_due(p_now)) then
    insert into private.job_runs (job, started_at, finished_at, rows)
    values ('media-sweep', pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp(), 0);
    return 0;
  end if;
  if exists (select 1 from private.storage_deletions as d where d.queued_at <= p_now - interval '1 hour') then
    v_error := 'photos_overdue';
  end if;
  begin
    if private.call_function('media-sweep') is null then
      v_error := concat_ws('; ', v_error, 'wake: not_configured');
    else
      v_rows := 1;
    end if;
  exception when others then
    v_error := concat_ws('; ', v_error, 'wake: ' || sqlstate);
  end;
  insert into private.job_runs (job, started_at, finished_at, rows, error)
  values ('media-sweep', pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp(), v_rows, v_error);
  return v_rows;
end;
$$;
revoke all on function private.job_media_sweep(timestamptz) from public, anon, authenticated, service_role;

select cron.schedule('media-sweep', '*/5 * * * *', 'select private.job_media_sweep(now())');
