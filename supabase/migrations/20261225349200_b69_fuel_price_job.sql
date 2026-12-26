-- B69 part 4, extra X3's hourly wake of the Edge Function fuel-price-fetch (design 04 §7.7.1; 03 §6; 08 PR-8). The job
-- does nothing while features.pricing is off, so no host asks IPT for a page before the extra opens.

-- 01 §10.1: the wake's name catalogue, with fuel-price-fetch. 20261225347200's function (which added trip-quote), copied
-- whole with the one name added.
-- replaces: private.call_function 20261225347200
create or replace function private.call_function(p_name text) returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_ts text;
begin
  if p_name is null or p_name not in ('notify-dispatch', 'push-receipts', 'export-sweep', 'trip-quote',
    'fuel-price-fetch') then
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
-- Same privileges as before (a replace keeps them; the statement is here for the SQL conventions check).
revoke all on function private.call_function(text) from public, anon, authenticated, service_role;

-- 04 §7.7.1: 07:00 to 22:00 in Beirut, so no DST arithmetic sits in the schedule (the hour, not the minute: pg_cron may
-- start the 22:00 run a moment late). A run with nothing to do still writes its row, with no error, as ops-health
-- counts an hourly job with no success for three hours as stale. What the function met is its own row
-- (svc.fuel_fetch_failed). Returns 1 when the wake was queued, else 0.
create function private.job_fuel_price_fetch(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_error text;
begin
  insert into private.job_runs (job, started_at) values ('fuel-price-fetch', pg_catalog.clock_timestamp())
  returning id into v_run;
  if private.feature('pricing') and extract(hour from p_now at time zone 'Asia/Beirut') between 7 and 22 then
    begin
      if private.call_function('fuel-price-fetch') is null then
        v_error := 'wake: not_configured';
      else
        v_rows := 1;
      end if;
    exception when others then
      v_error := 'wake: ' || sqlstate;
    end;
  end if;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows, error = v_error
  where r.id = v_run;
  return v_rows;
end;
$$;
revoke all on function private.job_fuel_price_fetch(timestamptz) from public, anon, authenticated, service_role;
comment on function private.job_fuel_price_fetch(timestamptz) is
  'B69 part 4, 04 §7.7.1: the hourly wake of fuel-price-fetch, 07:00 to 22:00 in Beirut, while features.pricing is on; a wake that cannot be queued is an error in job_runs.';

select cron.schedule('fuel-price-fetch', '0 * * * *', 'select private.job_fuel_price_fetch(now())');
