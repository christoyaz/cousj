-- B36 part 5c (design 03 §6 `route-retry`, 04 §3.3.4, 01 §10.1): the retry job of trip-quote's recompute sweep.
-- A removed stop (cancel_booking, remove_passenger) leaves a trip's route stale, and an OSRM outage leaves one
-- estimated; trip-quote (mode recompute, signed wake, no member token) turns them fresh. This job wakes it every ten
-- minutes, and only while private.recompute_candidates names a trip, so a quiet system sends nothing. The wake carries
-- no data: the function claims its own work and the apply drops a stale quote (T-ST-6), so a double wake is harmless.
-- A wake that cannot be queued (no address or secret in Vault) is an error in job_runs, as export-sweep's is.

-- 01 §10.1: the wake's name catalogue, with trip-quote. Built on b43's function (20261222230000), copied whole with
-- the one name added (nothing replaced it since; read again from main before this landed).
create or replace function private.call_function(p_name text) returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_ts text;
begin
  if p_name is null or p_name not in ('notify-dispatch', 'push-receipts', 'export-sweep', 'trip-quote') then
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

-- Same privileges as before (a replace keeps them; the statement is here for the SQL conventions check).
revoke all on function private.call_function(text) from public, anon, authenticated, service_role;

-- Wakes trip-quote when a future trip's route needs a recompute at p_now. Returns 1 when the wake was queued, else 0.
create function private.job_route_retry(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_error text;
begin
  insert into private.job_runs (job, started_at) values ('route-retry', pg_catalog.clock_timestamp())
  returning id into v_run;
  begin
    if jsonb_array_length(private.recompute_candidates(p_now, 1)) > 0 then
      if private.call_function('trip-quote') is null then
        v_error := 'wake: not_configured';
      else
        v_rows := 1;
      end if;
    end if;
  exception when others then
    v_error := 'wake: ' || sqlstate;
  end;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows, error = v_error
  where r.id = v_run;
  return v_rows;
end;
$$;
revoke all on function private.job_route_retry(timestamptz) from public, anon, authenticated, service_role;
comment on function private.job_route_retry(timestamptz) is
  'B36 part 5c, 04 §3.3.4: wakes trip-quote''s recompute sweep when a future trip''s route is stale, estimated or on an old OSRM dataset; a wake that cannot be queued is an error in job_runs.';

-- 03 §6: in UTC, at minute 8 of every ten (IX-34), as the other jobs.
select cron.schedule('route-retry', '8-59/10 * * * *', 'select private.job_route_retry(now())');
