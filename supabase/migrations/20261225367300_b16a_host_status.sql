-- Issue 1353 (01 §14.5): ops-health read the backup job's two files from a mounted folder, but a function of the
-- self-hosted edge runtime cannot read a mounted file (shown on the pinned image), so backup_fresh and disk_ok were
-- always false on staging. The backup job now writes the same two facts here, from the host's own database session,
-- and svc.ops_health returns them. A time and a percentage; no member data.
create table private.host_status (
  name text primary key check (name in ('backup_ok', 'disk')),
  at timestamptz not null,
  pct smallint check (pct between 0 and 100),
  constraint host_status_pct_chk check ((name = 'disk') = (pct is not null))
);
alter table private.host_status enable row level security;
revoke all on table private.host_status from public, anon, authenticated, service_role;
comment on table private.host_status is
  'Issue 1353, 01 §14.5: what the host''s backup job last reported for ops-health: its last good run and the data disk''s use.';

-- replaces: svc.ops_health 20261220030000
create or replace function svc.ops_health(p_now timestamptz) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'outbox_lag_s', coalesce((
      select pg_catalog.floor(extract(epoch from p_now - pg_catalog.min(o.next_attempt_at)))
      from private.notification_outbox as o
      where o.status in ('pending', 'failed') and o.next_attempt_at <= p_now), 0),
    'outbox_failed_24h', (
      select pg_catalog.count(*) from private.notification_outbox as o
      where o.status = 'dead' and o.created_at > p_now - interval '24 hours' and o.created_at <= p_now),
    'jobs', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
          'job', j.jobname,
          'schedule', j.schedule,
          'active', j.active,
          'last_success_at', (
            select pg_catalog.max(r.finished_at) from private.job_runs as r
            where r.job = j.jobname and r.error is null and r.finished_at <= p_now),
          'failed_24h', (
            select pg_catalog.count(*) from private.job_runs as r
            where r.job = j.jobname and r.error is not null
              and r.started_at > p_now - interval '24 hours' and r.started_at <= p_now)
          + (
            select pg_catalog.count(*) from cron.job_run_details as d
            where d.jobid = j.jobid and d.status = 'failed'
              and d.start_time > p_now - interval '24 hours' and d.start_time <= p_now))
        order by j.jobname)
      from cron.job as j), '[]'::jsonb),
    'host', (
      select pg_catalog.jsonb_build_object(
        'backup_at', pg_catalog.max(
          pg_catalog.to_char(h.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
          filter (where h.name = 'backup_ok'),
        'disk_at', pg_catalog.max(
          pg_catalog.to_char(h.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
          filter (where h.name = 'disk'),
        'disk_used_pct', pg_catalog.max(h.pct))
      from private.host_status as h))
$$;
revoke all on function svc.ops_health(timestamptz) from public, anon, authenticated;
grant execute on function svc.ops_health(timestamptz) to service_role;
comment on function svc.ops_health(timestamptz) is
  'B16a, 01 §14.5: counts and times for ops-health (outbox lag, dead push rows, pg_cron jobs, the host''s last backup and disk use); no member data.';
