-- B43 part 7 follow-up (the student's decision of 23 Dec 2026): the record of a failed export is kept 30 days. A failed export
-- never had an expires_at, so its row was kept for ever; the retention job now deletes it 30 days after it was asked for
-- (an abandoned build turns failed only when export_mark_failed runs or the member asks again, 02 §6.1.10). A row still requested or building has no period and stays.
-- private.job_retention_exports (b43_privacy_retention.sql) as it was, with the one delete added.
-- replaces: private.job_retention_exports 20261222230000
create or replace function private.job_retention_exports(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_expired integer;
  v_deleted integer;
  v_failed integer;
  v_sso integer;
begin
  update public.data_exports as e set status = 'expired'
  where e.status = 'ready' and e.expires_at <= p_now;
  get diagnostics v_expired = row_count;
  delete from public.data_exports as e
  where e.status = 'expired' and e.expires_at + interval '30 days' <= p_now;
  get diagnostics v_deleted = row_count;
  -- A failed export has no expires_at: its row goes 30 days after it was asked for (the student's decision, 23 Dec 2026).
  -- One still requested or building has no period and is kept.
  delete from public.data_exports as e
  where e.status = 'failed' and e.requested_at + interval '30 days' <= p_now;
  get diagnostics v_failed = row_count;
  delete from private.session_sso as s
  where s.sso_at <= p_now - interval '1 hour'
    and not exists (select 1 from auth.sessions as a where a.id = s.session_id);
  get diagnostics v_sso = row_count;
  return v_expired + v_deleted + v_failed + v_sso;
end;
$$;
revoke all on function private.job_retention_exports(timestamp with time zone) from public, anon, authenticated, service_role;
comment on function private.job_retention_exports(timestamp with time zone) is
  'B43 part 7a, 02 §10.1: expires ready exports at expires_at, deletes expired rows 30 days later, failed rows 30 days after requested_at (the student, 23 Dec 2026), and the SSO rows of ended sessions.';
