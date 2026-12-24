-- B13a (design 03 §3.20 steps 4-5): the receipts window reaches 65 minutes back instead of 35. A run that Expo
-- failed (503, a time-out) used to lose every ticket older than 20 minutes: the next run, 15 minutes later, did
-- not see them, and a dead token stayed. Reading a ticket again changes nothing. Forward-only; both functions
-- are B13a's with that one bound changed.

-- replaces: svc.push_receipts_due 20261113120000
-- replaces: private.job_push_receipts 20261113120000
create or replace function svc.push_receipts_due() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('ticket_id', k.value ->> 'id', 'token', t.token)
    order by o.id, k.value ->> 'id'), '[]')
  from private.notification_outbox as o
  cross join lateral jsonb_array_elements(o.ticket_ids) as k
  join public.push_tokens as t on t.id::text = k.value ->> 'token_id'
  where o.status = 'sent' and o.sent_at > now() - interval '65 minutes' and o.sent_at <= now() - interval '15 minutes'
$$;
revoke all on function svc.push_receipts_due() from public, anon, authenticated;
grant execute on function svc.push_receipts_due() to service_role;
comment on function svc.push_receipts_due() is
  'B13a, 03 §3.20: the Expo tickets of rows sent 15 to 65 minutes ago, with their tokens, for push-receipts.';

create or replace function private.job_push_receipts(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_error text;
begin
  insert into private.job_runs (job, started_at) values ('push-receipts', pg_catalog.clock_timestamp())
  returning id into v_run;
  begin
    select count(*) into v_rows from private.notification_outbox as o
    where o.status = 'sent' and o.ticket_ids <> '[]'::jsonb
      and o.sent_at > p_now - interval '65 minutes' and o.sent_at <= p_now - interval '15 minutes';
    if v_rows > 0 then
      perform private.call_function('push-receipts');
    end if;
  exception when others then
    v_error := 'wake: ' || sqlstate;
  end;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows, error = v_error
  where r.id = v_run;
  return v_rows;
end;
$$;
revoke all on function private.job_push_receipts(timestamptz) from public, anon, authenticated, service_role;
