-- B19 follow-up (06 §4.2 step 6, §4.5; 08 §5.9). An access token says what was true when it was issued, so the
-- staff guard now also reads what still stands. (1) Where it asks for MFA, the caller must still have a verified
-- authenticator: once it is removed (RB-MFA-RESET), the answer is mfa_required. (2) The token's session must still
-- exist: after a sign-out, or once the session is ended, the answer is reauth_required. Both are lookups by an index.
-- Staff calls only: members' step-up (private.assert_recent_sso) is unchanged. The rest of the body and the
-- function's rights are as they were.
create or replace function private.require_staff(p_min_role public.staff_role) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  if v_uid is null or p_min_role is null or not private.has_role(v_uid, p_min_role) then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;
  if coalesce(current_setting('app.staff_mfa_required', true), 'on') <> 'off'
     and (coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2'
       or not exists (select 1 from auth.mfa_factors as f
                      where f.user_id = v_uid and f.factor_type = 'totp' and f.status = 'verified')) then
    raise exception using errcode = 'PT403', message = 'mfa_required', hint = 'errors.mfa_required';
  end if;
  perform private.assert_recent_sso(interval '8 hours');
  -- The step-up above accepted the session id, so it reads as a uuid here.
  if not exists (select 1 from auth.sessions as s
                 where s.id = ((select auth.jwt()) ->> 'session_id')::uuid and s.user_id = v_uid) then
    raise exception using errcode = 'PT401', message = 'reauth_required', hint = 'errors.reauth_required';
  end if;
  return v_uid;
end;
$$;
revoke all on function private.require_staff(public.staff_role) from public, anon, authenticated, service_role;
