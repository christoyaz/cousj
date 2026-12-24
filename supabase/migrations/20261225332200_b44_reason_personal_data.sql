-- B44 (C07; 06 §5.2, 08 §13.4): a staff reason holding personal data (an e-mail, a phone number, a coordinate or a
-- token) is refused at the door with invalid_input {field: reason, rule: personal_data}. Before, only the
-- audit_log CHECK caught it, as a raw 23514. The rule itself is private.no_personal_data, the one the CHECK uses.
-- replaces: private.require_reason 20261112090000
create or replace function private.require_reason(p_reason text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v_reason constant text := btrim(p_reason);
begin
  if v_reason is null or char_length(v_reason) not between 10 and 500 or not private.is_clean_text(v_reason, 500) then
    raise exception using
      errcode = 'PT400',
      message = 'reason_required',
      hint = 'errors.reason_required';
  end if;
  if not private.no_personal_data(v_reason) then
    perform private.invalid_input('reason', 'personal_data');
  end if;
  return v_reason;
end;
$$;
revoke all on function private.require_reason(text) from public, anon, authenticated, service_role;
