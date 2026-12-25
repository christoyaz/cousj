-- 02 §6.3.3 Grants: why a trip was cancelled is not a column members read. A rider learns what happened from
-- list_my_trips, which words the reason for them. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(5);
set local search_path = "$user", public, extensions;

select ok(not has_column_privilege('authenticated', 'public.trips', 'cancel_reason_code', 'select'),
  'members have no select on trips.cancel_reason_code');
select ok(not has_column_privilege('anon', 'public.trips', 'cancel_reason_code', 'select'),
  'nor has anon');
select ok(has_column_privilege('authenticated', 'public.trips', 'cancelled_at', 'select')
  and has_column_privilege('authenticated', 'public.trips', 'cancelled_by', 'select')
  and has_column_privilege('authenticated', 'public.trips', 'cancel_reason_text', 'select')
  and has_column_privilege('authenticated', 'public.trips', 'late_cancel', 'select'),
  'the other cancel columns stay granted');

update public.trips set status = 'cancelled', cancelled_at = now(), cancelled_by = 'system',
  cancel_reason_code = 'other' where id = 'a2800000-0000-4000-8000-000000000001';
select set_config('request.jwt.claims', jsonb_build_object('sub', p.user_id, 'role', 'authenticated')::text, true)
from tests.personas as p where p.code = 'U-ACC';
set local role authenticated;
select throws_ok('select cancel_reason_code from public.trips', '42501', null, 'a rider cannot select it');
select lives_ok('select id, status, cancelled_by from public.trips', 'and still reads the trip''s state');
reset role;

select * from finish();
rollback;
