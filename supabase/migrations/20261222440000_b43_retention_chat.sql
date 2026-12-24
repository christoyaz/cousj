-- B43 part 7b (design 02 §10.1, §6.5.1, §6.5.2; 08 §20.7, T-RET-01): the nightly privacy-retention job deletes chats
-- 30 days after the trip. `purge_after` already stops the reads; this removes the rows.

-- A conversation goes, with its messages, at purge_after, unless an open report names it or a contest of its booking
-- or trip is open. A held thread (legal_hold) goes only once its reports are all closed, chat.purge_after_trip days
-- after the last close; a hold with no report to date it from is never lifted here. Reports keep their own snapshot
-- (their links are set null). A thread someone is writing to is left for the next night; the reports naming the
-- others are locked before the delete reads them, so a reopen in flight is waited for and seen. Returns the
-- conversations deleted.
create function private.job_retention_chat(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_due uuid[];
  v_deleted integer;
begin
  select coalesce(array_agg(x.id), '{}') into v_due
  from (select c.id from public.conversations as c where c.purge_after <= p_now order by c.id
    for update skip locked) as x;
  perform 1 from public.reports as r where r.conversation_id = any (v_due) order by r.id for update;
  delete from public.conversations as c
  where c.id = any (v_due)
    and not exists (select 1 from public.reports as r
      where r.conversation_id = c.id and r.status in ('open', 'in_review', 'escalated'))
    and not exists (select 1 from public.disputes as d
      where d.status = 'open' and (d.booking_id = c.booking_id or (d.booking_id is null and d.trip_id = c.trip_id)))
    and (not c.legal_hold
      or (select max(r.closed_at) from public.reports as r where r.conversation_id = c.id)
        + make_interval(days => (private.setting('chat.purge_after_trip') #>> '{}')::integer) <= p_now);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
revoke all on function private.job_retention_chat(timestamptz) from public, anon, authenticated, service_role;
comment on function private.job_retention_chat(timestamptz) is
  'B43 part 7b, 02 §10.1: deletes conversations and their messages at purge_after unless a report or contest holds them.';

-- 03 §6 privacy-retention, with the chat step. The body is part 7a's and nothing else.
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
    v_step := private.job_retention_chat(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_chat: ' || sqlstate);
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

-- 02 §6.5.1: a chat's dates are "re-fixed by the steps that move a trip's end". They were set once, from the
-- booking's window snapshot, so a trip moved by a time edit kept the old dates and this job would delete its chat
-- early. One trigger on trips covers every writer of the window (the driver's edit, dst-reanchor, a later step).
-- An open thread closes and is purged relative to the trip's window; a closed one (cancel, block, moderation) keeps
-- the instant it closed, never after its purge date.
create function private.refix_conversations(p_trip uuid) returns void
language sql security definer set search_path = ''
as $$
  update public.conversations as c
  set read_only_at = case when c.closed_reason is null
        then least(d.read_only, d.purge)
        else least(c.read_only_at, d.purge) end,
      purge_after = d.purge
  from (select t.window_end_at + make_interval(hours => (private.setting('chat.read_only_after_trip') #>> '{}')::int)
          as read_only,
        t.window_end_at + make_interval(days => (private.setting('chat.purge_after_trip') #>> '{}')::int) as purge
      from public.trips as t where t.id = p_trip) as d
  where c.trip_id = p_trip
$$;
revoke all on function private.refix_conversations(uuid) from public, anon, authenticated, service_role;

create function private.follow_trip_window() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.refix_conversations(new.id);
  return null;
end;
$$;
revoke all on function private.follow_trip_window() from public, anon, authenticated, service_role;
create trigger trips_refix_conversations after update on public.trips
  for each row when (old.window_end_at is distinct from new.window_end_at)
  execute function private.follow_trip_window();

-- Rows already wrong: a thread whose booking still holds a window the trip has since left.
select private.refix_conversations(t.id) from public.trips as t
where exists (select 1 from public.conversations as c join public.bookings as b on b.id = c.booking_id
  where c.trip_id = t.id and b.window_end_at is distinct from t.window_end_at);
