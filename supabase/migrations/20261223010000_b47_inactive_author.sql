-- B47 (08 §23): a suspension or a ban can commit while the member's own publish, request or pin call waits for the
-- member's lock. The call passed private.assert_active_member before that, so the insert checks again, with a new
-- snapshot. A trigger, so a later re-creation of a call cannot drop it. Only the signed-in member's own rows are
-- checked: a job (no auth.uid()) and a write about another member are left to their callers' checks.
create function private.refuse_inactive_author() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_col text;
begin
  foreach v_col in array tg_argv loop
    if (to_jsonb(new) ->> v_col)::uuid = v_uid then
      perform private.assert_active_member(v_uid);
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function private.refuse_inactive_author() from public, anon, authenticated;

create trigger trips_refuse_inactive_author before insert on public.trips
  for each row execute function private.refuse_inactive_author('driver_id');
create trigger trip_series_refuse_inactive_author before insert on public.trip_series
  for each row execute function private.refuse_inactive_author('driver_id');
create trigger ride_requests_refuse_inactive_author before insert on public.ride_requests
  for each row execute function private.refuse_inactive_author('passenger_id', 'driver_id');
create trigger passenger_requests_refuse_inactive_author before insert on public.passenger_requests
  for each row execute function private.refuse_inactive_author('passenger_id');
