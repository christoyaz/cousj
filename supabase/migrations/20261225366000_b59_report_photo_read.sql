-- B59 (06 §9.3, review-log X1-9's moderator branch): staff read the photo a report kept, for get-media-url.
-- Forward-only.

create function public.admin_get_report_photo(p_report_id uuid) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_report public.reports;
begin
  perform private.assert_photos_on();
  select r.* into v_report from public.reports as r where r.id = p_report_id;
  -- As admin_get_report: a party to the report does not learn it is there (06 R-11).
  if not found or private.is_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id) then
    perform private.not_found('report_id');
  end if;
  -- X1-9: only while the report is open, in_review or escalated.
  if v_report.status in ('actioned', 'dismissed') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_report.status, 'allowed', array['open', 'in_review', 'escalated'])::text,
      hint = 'errors.invalid_state';
  end if;
  if v_report.evidence ->> 'photo_path' is not null then
    perform private.audit(v_actor, 'report.view', 'report', v_report.id::text);
  end if;
  return v_report.evidence ->> 'photo_path';
end;
$$;
revoke all on function public.admin_get_report_photo(uuid) from public, anon, service_role;
grant execute on function public.admin_get_report_photo(uuid) to authenticated;
comment on function public.admin_get_report_photo(uuid) is
  'The object name of the photo a report kept (06 §9.3), for get-media-url: moderator or admin with MFA, never a party to the report, only while it is open; audited report.view.';
