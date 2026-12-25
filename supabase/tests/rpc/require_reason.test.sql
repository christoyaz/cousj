-- private.require_reason (06 §5.2; 08 §13.4): a reason holding personal data is refused with a coded error at the
-- door, not by the audit_log CHECK as a raw 23514 (C07 known low).
begin;
select plan(9);

select throws_ok($$select private.require_reason('call +000 000 0000 now please')$$, 'PT400', 'invalid_input', 'a phone number is refused');
select throws_ok($$select private.require_reason('mail someone@example.test about it')$$, 'PT400', 'invalid_input', 'an e-mail address is refused');
select throws_ok($$select private.require_reason('moved to 33.8601, 35.5601 today')$$, 'PT400', 'invalid_input', 'a coordinate is refused');
select throws_ok($$select private.require_reason('token eyJabcdefgh.ijk pasted here')$$, 'PT400', 'invalid_input', 'a token is refused');

create function pg_temp.detail_of(p_reason text) returns text language plpgsql as $$
declare
  v_detail text;
begin
  perform private.require_reason(p_reason);
  return null;
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return v_detail;
end;
$$;
select is(pg_temp.detail_of('call +000 000 0000 now please'), '{"field" : "reason", "rule" : "personal_data"}', 'it names the field and the rule (03 §1.3)');

select is(private.require_reason('  checked on 2026-12-23 at 14:30  '), 'checked on 2026-12-23 at 14:30', 'a date and a time are not a phone');
select is(private.require_reason('see report b0900000-0000-4000-8000-000000000001'), 'see report b0900000-0000-4000-8000-000000000001', 'an id is not a phone');
select throws_ok($$select private.require_reason('short')$$, 'PT400', 'reason_required', 'a short reason is still reason_required');
select throws_ok($$select private.require_reason(null)$$, 'PT400', 'reason_required', 'a missing reason is still reason_required');

select * from finish();
rollback;
