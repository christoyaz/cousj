-- B38 part 1d, the contests (design 02 §4 dispute_subject, dispute_opener, dispute_status, dispute_decision;
-- §6.8.2; 03 §3.12): "either side can contest within 24 h". The parties read a dispute, never resolved_by or the
-- internal resolution_reason; nobody writes one from a client (open_contest, withdraw_contest, the system paths and
-- admin_resolve_dispute do). late_arrival came with B38c, payment and the money decisions come with X6. Fictitious
-- people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(50);
set local search_path = "$user", public, extensions;

-- 1. The enums (02 §4), narrowed to what the core writes before X6.
select enum_has_labels('public', 'dispute_subject',
  array['passenger_no_show', 'driver_no_show', 'conflicting_no_show', 'interrupted_trip', 'late_arrival'],
  'dispute_subject: the no-shows, conflicting claims, interrupted trip, late arrival (payment X6)');
select enum_has_labels('public', 'dispute_opener', array['passenger', 'driver', 'system'],
  'dispute_opener: passenger, driver, system');
select enum_has_labels('public', 'dispute_status', array['open', 'decided', 'withdrawn'],
  'dispute_status: open, decided, withdrawn');
select enum_has_labels('public', 'dispute_decision',
  array['uphold', 'void', 'passenger_absent', 'driver_absent', 'both_void'],
  'dispute_decision: the core decisions (release, refund, split come with X6)');

-- 2. The table (02 §6.8.2).
select has_table('public', 'disputes', 'public.disputes exists');
select columns_are('public', 'disputes', array['id', 'subject', 'trip_id', 'booking_id', 'reliability_event_id',
  'opened_by', 'opened_role', 'against_user_id', 'reason_code', 'note', 'window_ends_at', 'status', 'decision',
  'decision_detail', 'resolved_by', 'resolved_at', 'resolution_reason', 'opened_at', 'updated_at'],
  'the columns of 02 §6.8.2');
select col_is_pk('public', 'disputes', 'id', 'id is the primary key');
select col_default_is('public', 'disputes', 'id', 'gen_random_uuid()', 'id defaults to gen_random_uuid()');
select col_default_is('public', 'disputes', 'status', 'open', 'status defaults to open');
select col_default_is('public', 'disputes', 'decision_detail', '{}', 'decision_detail defaults to {}');
select col_not_null('public', 'disputes', c, c || ' is not null')
from unnest(array['subject', 'trip_id', 'opened_role', 'window_ends_at', 'status', 'decision_detail', 'opened_at',
  'updated_at']) as c;
select is((select string_agg(a.attname || '=' || c.confdeltype::text, ',' order by a.attname)
    from pg_catalog.pg_constraint as c
    join pg_catalog.pg_attribute as a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.conrelid = 'public.disputes'::regclass and c.contype = 'f'),
  'against_user_id=n,booking_id=r,opened_by=n,reliability_event_id=r,resolved_by=n,trip_id=r',
  'the FKs: trip, booking and mark restrict; the people set null (02 §6.8.2, §6 deletion)');

-- 3. The keys (02 §6.8.2).
select ok((select i.indisunique and pg_catalog.pg_get_expr(i.indpred, i.indrelid) = '(status = ''open''::dispute_status)'
    from pg_catalog.pg_index as i where i.indrelid = 'public.disputes'::regclass
      and pg_catalog.pg_get_indexdef(i.indexrelid) like '%(booking_id)%' and i.indnatts = 1 and i.indisunique),
  'one open dispute per booking');
select ok((select i.indisunique from pg_catalog.pg_index as i where i.indrelid = 'public.disputes'::regclass
    and pg_catalog.pg_get_indexdef(i.indexrelid) like '%(trip_id, subject)%'
    and pg_catalog.pg_get_expr(i.indpred, i.indrelid) like '%booking_id IS NULL%'),
  'one open trip-level dispute per trip and subject');
select ok(exists (select 1 from pg_catalog.pg_index as i where i.indrelid = 'public.disputes'::regclass
    and pg_catalog.pg_get_indexdef(i.indexrelid) like '%(status, opened_at)%'
    and pg_catalog.pg_get_expr(i.indpred, i.indrelid) = '(status = ''open''::dispute_status)'),
  'the console queue index (status, opened_at) where open');

-- 4. Who reads it (02 §6.8.2 RLS and Grants): RLS on, the parties, never resolved_by or resolution_reason.
select ok((select c.relrowsecurity from pg_catalog.pg_class as c where c.oid = 'public.disputes'::regclass),
  'RLS is enabled');
select policies_are('public', 'disputes', array['disputes_select'], 'one policy, the read');
select is(has_column_privilege('authenticated', 'public.disputes', c, 'select'), false,
  c || ' is not granted (02 §6.8.2 Grants)')
from unnest(array['resolved_by', 'resolution_reason']) as c;
select is((select count(*)::int from unnest(array['id', 'subject', 'trip_id', 'booking_id', 'reliability_event_id',
    'opened_by', 'opened_role', 'against_user_id', 'reason_code', 'note', 'window_ends_at', 'status', 'decision',
    'decision_detail', 'resolved_at', 'opened_at', 'updated_at']) as c
    where has_column_privilege('authenticated', 'public.disputes', c, 'select')), 17,
  'every other column is granted');
select is((select count(*)::int from unnest(array['insert', 'update', 'delete', 'truncate']) as p
    where has_table_privilege('authenticated', 'public.disputes', p)), 0, 'no client write (no DML grant)');
select is((select count(*)::int from unnest(array['select', 'insert', 'update', 'delete', 'truncate']) as p
    where has_table_privilege('anon', 'public.disputes', p)), 0, 'anon gets nothing');

-- 5. The checks (02 §6.8.2).
select throws_like($$insert into public.disputes (subject, trip_id, booking_id, opened_role, window_ends_at, status, resolved_at)
    values ('passenger_no_show', 'a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000002',
      'system', now(), 'decided', now())$$,
  '%"disputes_decision_chk"%', 'decided needs a decision (resolved_at set)');
select throws_like($$insert into public.disputes (subject, trip_id, booking_id, opened_role, window_ends_at, status, decision)
    values ('passenger_no_show', 'a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000002',
      'system', now(), 'decided', 'void')$$,
  '%"disputes_resolved_at_chk"%', 'decided needs resolved_at (decision set)');
select throws_like($$insert into public.disputes (subject, trip_id, booking_id, opened_role, window_ends_at, decision)
    values ('passenger_no_show', 'a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000002',
      'system', now(), 'void')$$,
  '%"disputes_decision_chk"%', 'an open dispute carries no decision');
select throws_like($$insert into public.disputes (subject, trip_id, booking_id, opened_role, window_ends_at, resolved_at)
    values ('passenger_no_show', 'a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000002',
      'system', now(), now())$$,
  '%"disputes_resolved_at_chk"%', 'an open dispute carries no resolved_at');
select throws_like($$insert into public.disputes (subject, trip_id, booking_id, opened_role, window_ends_at, reason_code)
    values ('passenger_no_show', 'a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000002',
      'system', now(), 'because')$$,
  '%"disputes_reason_code_chk"%', 'reason_code is one of 02''s list');
select throws_like($$insert into public.disputes (subject, trip_id, booking_id, opened_role, window_ends_at, note)
    values ('passenger_no_show', 'a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000002',
      'system', now(), repeat('x', 501))$$,
  '%"disputes_note_chk"%', 'note is clean text of at most 500 characters');
select throws_ok($$insert into public.disputes (subject, trip_id, booking_id, opened_role, window_ends_at)
    values ('passenger_no_show', 'a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001',
      'system', now())$$,
  '23505', 'duplicate key value violates unique constraint "disputes_open_booking_key"',
  'a second open dispute on B1 is refused');
select lives_ok($$insert into public.disputes (subject, trip_id, booking_id, opened_role, window_ends_at, status,
      decision, resolved_at, resolution_reason)
    values ('conflicting_no_show', 'a2800000-0000-4000-8000-000000000001', 'a3300000-0000-4000-8000-000000000001',
      'system', now(), 'decided', 'both_void', now(), 'fixture: an older decided dispute on B1')$$,
  'a decided dispute beside the open one is allowed');
select col_type_is('public', 'disputes', 'decision_detail', 'jsonb', 'decision_detail is jsonb');

-- 6. The rows each member reads (the matrix's DP1, plus a trip-level row planted here).
insert into public.disputes (id, subject, trip_id, booking_id, opened_role, window_ends_at)
values ('a3800000-0000-4000-8000-0000000000d2', 'interrupted_trip', 'a2800000-0000-4000-8000-000000000001', null,
  'system', now() + interval '1 day');

select tests.authenticate_as('U-ACC');
select is((select count(*)::int from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d1'), 1,
  'U-ACC (the opener, B1''s passenger) reads DP1');
select is((select count(*)::int from public.disputes where booking_id is null), 1,
  'U-ACC reads the trip-level dispute (rls_trip_participant: the booked passenger since B33 part 1b)');
select is((select count(*)::int from public.disputes where booking_id = 'a3300000-0000-4000-8000-000000000001'), 2,
  'U-ACC reads both of B1''s disputes, the decided one too');
select throws_ok($$select resolution_reason from public.disputes$$, '42501', null,
  'U-ACC cannot read resolution_reason');
select throws_ok($$update public.disputes set status = 'withdrawn'$$, '42501', null, 'U-ACC cannot update');

reset role;
select tests.authenticate_as('U-DRV');
select is((select count(*)::int from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d1'), 1,
  'U-DRV (against, B1''s driver) reads DP1');
select is((select count(*)::int from public.disputes where id = 'a3800000-0000-4000-8000-0000000000d2'), 1,
  'U-DRV (the trip''s driver) reads the trip-level dispute');

reset role;
select tests.authenticate_as('U-CXL');
select is((select count(*)::int from public.disputes), 0, 'U-CXL (a co-passenger) reads none');
select throws_ok($$insert into public.disputes (subject, trip_id, opened_role, window_ends_at)
    values ('passenger_no_show', 'a2800000-0000-4000-8000-000000000001', 'passenger', now())$$,
  '42501', null, 'U-CXL cannot insert');

reset role;
select tests.authenticate_as('U-REQ');
select is((select count(*)::int from public.disputes), 0, 'U-REQ (a requester) reads none');
reset role;

-- 7. updated_at follows a change (the system writers touch it).
select ok((select tgname is not null from pg_catalog.pg_trigger
    where tgrelid = 'public.disputes'::regclass and not tgisinternal and tgname like '%updated_at%'),
  'an updated_at trigger');
select ok(not exists (select 1 from pg_catalog.pg_publication_tables where tablename = 'disputes'),
  'not in a Realtime publication');

select * from finish();
rollback;
