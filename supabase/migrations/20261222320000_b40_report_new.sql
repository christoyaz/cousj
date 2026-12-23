-- B40 (06 §12): a filed report tells the staff, staff.report_new (registered since B13a, never sent). A trigger on
-- public.reports rather than a fourth whole copy of create_report: every way a report is filed goes through the row.
-- Recipients: active moderators and admins who are no party (06 §5.3); a report about a staff member goes to the admins
-- only, who alone decide it (decisions log). Each gets an inbox row per report and at most one push in ten minutes
-- (06 §12): the push key is the ten-minute window.

create function private.reports_tell_staff() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_claims constant text := current_setting('request.jwt.claims', true);
  v_staff_target constant boolean := exists (select 1 from public.user_roles as ur where ur.user_id = new.target_user_id);
  v_window constant bigint := floor(extract(epoch from now()) / 600);
  v_staff uuid;
begin
  -- As the system's own notice (see admin_dismiss_report): the reporter is the acting member, and a block between a
  -- staff member and the reporter must never hide a report from them.
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  for v_staff in
    select distinct ur.user_id from public.user_roles as ur
    where private.has_role(ur.user_id, case when v_staff_target then 'admin' else 'moderator' end::public.staff_role)
      and not private.is_report_party(ur.user_id, new.reporter_id, new.target_user_id, new.trip_id)
    order by ur.user_id
  loop
    perform private.emit('staff.report_new', v_staff, jsonb_build_object('report_id', new.id),
      'staff.report_new:' || new.id::text || ':' || v_staff::text, now(),
      'staff.report_new:' || v_window::text || ':' || v_staff::text);
  end loop;
  perform pg_catalog.set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  return null;
end;
$$;
revoke all on function private.reports_tell_staff() from public, anon, authenticated, service_role;

create trigger reports_tell_staff after insert on public.reports
  for each row when (new.status = 'open') execute function private.reports_tell_staff();
