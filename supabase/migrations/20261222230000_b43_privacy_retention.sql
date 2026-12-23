-- B43 part 7 (design 02 §10.1, §6.1.4, §6.1.10, §6.13.1, §6.13.2; 03 §6; 08 §20.7; 01 §11): the nightly
-- privacy-retention job, built with its first sub-steps. The job is one function, private.job_privacy_retention,
-- run at 00:15 UTC; each sub-step is its own function that takes the clock as p_now and is idempotent, runs in
-- its own block (a failure in one never stops the rest), and the run writes one private.job_runs row. Built here:
--   job_retention_exports  an export is expired at its expires_at; an expired export's row goes 30 days after its
--                          expires_at; a row of private.session_sso whose session has ended goes;
--   job_purge_counters     a rate-limit counter goes 48 hours after its window ended, an idempotency key at 7 days.
-- The file of an export is deleted by the Edge Function export-sweep, which its own hourly job wakes (the file
-- lives 24 h, 01 §11, so a nightly wake would leave it up to 48 h): the Storage API is the only way to delete a
-- bucket file (storage.protect_delete refuses a DELETE on storage.objects), so no SQL can do it. The function
-- removes every file of the exports bucket that belongs to no ready export (svc.export_sweep_keep lists the paths
-- to keep) and is at least an hour old. The other sub-steps of 02 §10.1 (chat, locations, requests,
-- trip events, pseudonymisation, notifications, moderation, reliability, audit, reference) are later parts of B43.
-- Left out on purpose, no period is set for them in the design: an export that never became ready (failed,
-- requested, building) has no expires_at, so its row is kept.

-- 01 §10.1: the wake's name catalogue, with export-sweep. Built on b13a's function, copied whole with the one
-- name added (nothing replaced it since).
create or replace function private.call_function(p_name text) returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_ts text;
begin
  if p_name is null or p_name not in ('notify-dispatch', 'push-receipts', 'export-sweep') then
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

-- 02 §6.1.10, §10.1: ready exports past expires_at become expired; an expired export's row is deleted 30 days
-- after its expires_at; the SSO row of a session that has ended is deleted (02 §6.1.4: the cleanup joins
-- auth.sessions). A row under an hour old is left, since the sign-in hook writes it as the session is made.
-- Returns the number of rows changed.
create function private.job_retention_exports(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_expired integer;
  v_deleted integer;
  v_sso integer;
begin
  update public.data_exports as e set status = 'expired'
  where e.status = 'ready' and e.expires_at <= p_now;
  get diagnostics v_expired = row_count;
  delete from public.data_exports as e
  where e.status = 'expired' and e.expires_at + interval '30 days' <= p_now;
  get diagnostics v_deleted = row_count;
  delete from private.session_sso as s
  where s.sso_at <= p_now - interval '1 hour'
    and not exists (select 1 from auth.sessions as a where a.id = s.session_id);
  get diagnostics v_sso = row_count;
  return v_expired + v_deleted + v_sso;
end;
$$;

-- 02 §6.13.1, §6.13.2: a counter goes 48 hours after its window ended (the window's seconds are the digits after
-- the '@' of its action; one of absurd length is capped at 10^9 seconds, so it cannot stop the step), an
-- idempotency key at 7 days. A window of days ends at Beirut midnight, which on a day of 23 or 25 hours is an hour
-- off the seconds counted here: such a counter goes 47 or 49 hours after its window ended, long after it limited
-- anything. Returns the number of rows deleted.
create function private.job_purge_counters(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_counters integer;
  v_keys integer;
begin
  delete from private.rate_limit_counters as c
  where c.window_start
      + least(split_part(c.action, '@', 2)::numeric, 1000000000::numeric)::double precision * interval '1 second'
      + interval '48 hours' <= p_now;
  get diagnostics v_counters = row_count;
  delete from private.idempotency_keys as k where k.created_at + interval '7 days' <= p_now;
  get diagnostics v_keys = row_count;
  return v_counters + v_keys;
end;
$$;

-- 03 §6 privacy-retention (00:15 UTC): each sub-step in its own block, the error of one named by its step and
-- SQLSTATE only (never a message, which could carry a row). One job_runs row; returns the rows the steps changed.
create function private.job_privacy_retention(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_step integer;
  v_error text;
begin
  insert into private.job_runs (job, started_at) values ('privacy-retention', pg_catalog.clock_timestamp())
  returning id into v_run;
  begin
    v_step := private.job_retention_exports(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_exports: ' || sqlstate);
  end;
  begin
    v_step := private.job_purge_counters(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'purge_counters: ' || sqlstate);
  end;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows, error = v_error
  where r.id = v_run;
  return v_rows;
end;
$$;

-- 01 §11: hourly, the wake of export-sweep (pg_net sends after the commit; the clock is the function's and the keep
-- list's own). private.call_function returns null when the Vault address or secret is missing: that is an error
-- here, never a quiet success, since the files of personal data would stay. The function's own answer (403, 502,
-- some removals failed) never reaches job_runs, so the job also looks at the result: a file of the exports bucket
-- that is over 26 hours old (24 h of life, the hourly wake, an hour of grace) and belongs to no ready export is
-- overdue, and the run records `files_overdue` (a count of nothing but files; never a name). One job_runs row;
-- returns 1 when the wake was queued, else 0.
create function private.job_export_sweep(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_overdue integer;
  v_error text;
begin
  insert into private.job_runs (job, started_at) values ('export-sweep', pg_catalog.clock_timestamp())
  returning id into v_run;
  begin
    select count(*) into v_overdue from storage.objects as o
    where o.bucket_id = 'exports' and o.created_at <= p_now - interval '26 hours'
      and not exists (select 1 from public.data_exports as e
        where e.status = 'ready' and e.expires_at > p_now and e.object_path = o.name);
    if v_overdue > 0 then
      v_error := 'files_overdue';
    end if;
  exception when others then
    v_error := 'overdue_check: ' || sqlstate;
  end;
  begin
    if private.call_function('export-sweep') is null then
      v_error := concat_ws('; ', v_error, 'wake: not_configured');
    else
      v_rows := 1;
    end if;
  exception when others then
    v_error := concat_ws('; ', v_error, 'wake: ' || sqlstate);
  end;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows, error = v_error
  where r.id = v_run;
  return v_rows;
end;
$$;

-- 01 §11, 02 §6.1.10: what export-sweep must keep: the object paths of the exports that are ready and not yet
-- due. Every other file of the exports bucket belongs to no ready export. Service role only.
create function svc.export_sweep_keep() returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(e.object_path order by e.object_path), '{}'::text[])
  from public.data_exports as e
  where e.status = 'ready' and e.expires_at > now() and e.object_path is not null
$$;

revoke all on function private.job_retention_exports(timestamptz) from public, anon, authenticated, service_role;
revoke all on function private.job_purge_counters(timestamptz) from public, anon, authenticated, service_role;
revoke all on function private.job_privacy_retention(timestamptz) from public, anon, authenticated, service_role;
revoke all on function private.job_export_sweep(timestamptz) from public, anon, authenticated, service_role;
revoke all on function svc.export_sweep_keep() from public, anon, authenticated;
grant execute on function svc.export_sweep_keep() to service_role;
comment on function private.job_retention_exports(timestamptz) is
  'B43 part 7, 02 §10.1: expires ready exports at expires_at, deletes expired rows 30 days later, and the SSO rows of ended sessions.';
comment on function private.job_purge_counters(timestamptz) is
  'B43 part 7, 02 §10.1: rate-limit counters 48 h after their window ended, idempotency keys at 7 days.';
comment on function private.job_privacy_retention(timestamptz) is
  'B43 part 7, 03 §6: the nightly privacy-retention job; each sub-step in its own block, one job_runs row.';
comment on function private.job_export_sweep(timestamptz) is
  'B43 part 7, 01 §11: the hourly wake of export-sweep; a wake that cannot be queued, or a file of the exports bucket over 26 h old that no ready export names, is an error in job_runs.';
comment on function svc.export_sweep_keep() is
  'B43 part 7, 01 §11: the paths of the exports that are ready and not due; export-sweep deletes every other file of the exports bucket.';

-- 03 §6: in UTC, as the other jobs. The hourly wake is this part's addition to 03 §6's table (see the note).
select cron.schedule('privacy-retention', '15 0 * * *', 'select private.job_privacy_retention(now())');
select cron.schedule('export-sweep', '20 * * * *', 'select private.job_export_sweep(now())');
