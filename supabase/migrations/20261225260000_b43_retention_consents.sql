-- B43 (design 02 §6.1.7, §10.1; 08 §20.4; T-RET-01): the consents of a deleted member are deleted 12 months after the
-- account deletion, by the nightly job. The account is gone by then, so the deletion is dated by the audit row
-- `account.deleted` that svc.delete_account writes in the same transaction. No audit row, no delete. A future purge of
-- audit_log must not take an `account.deleted` row while that member still has consents. Forward-only.

create function private.job_retention_consents(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cutoff timestamptz := ((p_now at time zone 'Asia/Beirut') - interval '12 months') at time zone 'Asia/Beirut';
  v_rows integer;
begin
  -- consents is append-only except for the retention job (private.forbid_update_delete).
  perform set_config('cousj.retention_job', 'on', true);
  delete from public.consents as c
  where exists (select 1 from private.audit_log as a
      where a.entity = 'user' and a.entity_id = c.user_id::text and a.action = 'account.deleted' and a.at <= v_cutoff)
    -- Never the rows of an account that exists, whatever the trail says.
    and not exists (select 1 from auth.users as u where u.id = c.user_id)
    and not exists (select 1 from public.profiles as p where p.id = c.user_id);
  get diagnostics v_rows = row_count;
  perform set_config('cousj.retention_job', '', true);
  return v_rows;
end;
$$;
revoke all on function private.job_retention_consents(timestamptz) from public, anon, authenticated, service_role;
comment on function private.job_retention_consents(timestamptz) is
  'Nightly privacy-retention step (02 §6.1.7): consents of members whose account was deleted 12 Beirut calendar months ago or more, dated by the account.deleted audit row. Returns the rows deleted.';

create or replace function private.job_privacy_retention(p_now timestamptz default now()) returns integer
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
    v_step := private.job_retention_signin_log(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_signin_log: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_chat(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_chat: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_requests(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_requests: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_locations(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_locations: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_trip_events(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_trip_events: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_notifications(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_notifications: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_moderation(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_moderation: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_reliability(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_reliability: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_consents(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_consents: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_audit(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_audit: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_reference(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_reference: ' || sqlstate);
  end;
  begin
    v_step := private.job_pseudonymise_history(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_history: ' || sqlstate);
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
revoke all on function private.job_privacy_retention(timestamptz) from public, anon, authenticated, service_role;
