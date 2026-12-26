-- B43 (02 §6.13.5, 02 §10.1, 08 §13.4): the nightly job removes audit rows older than 12 months, except money
-- actions and the newest row, writes a checkpoint of the chain's head, and records where it left a gap, so that
-- private.verify_audit_chain() still tells a removal by hand from its own. Rolled back.
begin;
-- pg_cron writes job_runs rows of its own: none may land while this test counts.
lock table private.job_runs in share mode;
select plan(20);

-- Start from an empty log (the job's own exception to the append-only guard), inside this transaction.
select set_config('cousj.retention_job', 'on', true);
delete from private.audit_log;
select set_config('cousj.retention_job', '', true);

create function pg_temp.now_() returns timestamptz language sql immutable as $$ select timestamptz '2028-06-01 00:00+00' $$;
create function pg_temp.row_(p_name text, p_action text, p_at timestamptz) returns void language sql as $$
  insert into private.audit_log (at, actor_kind, action, entity, entity_id) values (p_at, 'system', p_action, 'test', p_name)
$$;
create function pg_temp.names() returns text language sql as $$
  select coalesce(string_agg(entity_id, ' ' order by id), '') from private.audit_log
$$;
create function pg_temp.problems() returns text language sql as $$
  select coalesce(string_agg(v.problem || ':' || coalesce(a.entity_id, '-'), ' ' order by v.id), '')
  from private.verify_audit_chain() as v left join private.audit_log as a on a.id = v.id
$$;

select pg_temp.row_('a', 'user.view', timestamptz '2027-01-01 00:00+00');
select pg_temp.row_('m', 'wallet.adjust', timestamptz '2027-01-01 00:00+00');
select pg_temp.row_('b', 'user.view', timestamptz '2027-05-31 23:59+00');
select pg_temp.row_('c', 'user.view', timestamptz '2027-06-01 00:00+00');
select pg_temp.row_('d', 'user.view', timestamptz '2027-01-01 00:00+00');

select ok((select relrowsecurity from pg_catalog.pg_class where oid = 'private.audit_checkpoints'::regclass)
  and (select relrowsecurity from pg_catalog.pg_class where oid = 'private.audit_bridges'::regclass), 'both tables have RLS');
select ok(not has_table_privilege('authenticated', 'private.audit_checkpoints', 'select, insert, update, delete')
  and not has_table_privilege('service_role', 'private.audit_checkpoints', 'select, insert, update, delete')
  and not has_table_privilege('authenticated', 'private.audit_bridges', 'select, insert, update, delete')
  and not has_table_privilege('service_role', 'private.audit_bridges', 'select, insert, update, delete'),
  'no client role has a privilege on them');

select is(private.purge_audit_log(pg_temp.now_()), 2, 'two rows are older than 12 months and neither money nor newest');
select is(pg_temp.names(), 'm c d', 'the money row, the young one (12 months to the second) and the newest stay');
select is(pg_temp.problems(), '', 'the chain still verifies');
select is((select count(*)::int from private.audit_checkpoints where purged = 2 and at = pg_temp.now_()
  and head_id = (select max(id) from private.audit_log)
  and head_hash = (select row_hash from private.audit_log order by id desc limit 1)), 1, 'the checkpoint holds the head');
select is(private.purge_audit_log(pg_temp.now_()), 0, 'a second run removes nothing');
select is((select count(*)::int from private.audit_checkpoints), 2, 'and still anchors the head');
select throws_ok('delete from private.audit_checkpoints', 'PT403', 'forbidden', 'a checkpoint cannot be removed');
select throws_ok('update private.audit_bridges set after_id = null', 'PT403', 'forbidden', 'a bridge cannot be changed');

-- Rows removed by hand are told apart, each in turn (the savepoint puts them back).
savepoint s;
select set_config('cousj.retention_job', 'on', true);
delete from private.audit_log where entity_id = 'm';
select is(pg_temp.problems(), 'prev_hash:c', 'the money row before a gap of the job''s own cannot go unseen');
rollback to savepoint s;
select set_config('cousj.retention_job', 'on', true);
delete from private.audit_log where entity_id = 'd';
select is(pg_temp.problems(), 'tail:-', 'rows missing from the end are seen against the checkpoint');
rollback to savepoint s;
select set_config('cousj.retention_job', 'on', true);
delete from private.audit_log where entity_id = 'c';
select is(pg_temp.problems(), 'prev_hash:d', 'a row removed from the middle is seen');

-- A broken chain is left alone: removing rows would destroy the evidence.
select throws_ok($$select private.purge_audit_log(pg_temp.now_() + interval '2 years')$$, 'PT409', 'invalid_state',
  'no purge while the chain does not verify');
select is(pg_temp.names(), 'm d', 'nothing more was removed');
rollback to savepoint s;
select set_config('cousj.retention_job', '', true);

-- A kept row before a gap, rewritten with its own hash worked out again: the gap's record pins it.
savepoint w;
select pg_temp.row_('y', 'user.view', timestamptz '2028-01-01 00:00+00');
select pg_temp.row_('e', 'wallet.adjust', timestamptz '2027-01-01 00:00+00');
select pg_temp.row_('f', 'user.view', timestamptz '2027-01-01 00:00+00');
select pg_temp.row_('g', 'user.view', timestamptz '2028-01-01 00:00+00');
select private.purge_audit_log(pg_temp.now_()) \g /dev/null
alter table private.audit_log disable trigger audit_log_append_only;
update private.audit_log set reason = 'edited' where entity_id = 'e';
update private.audit_log as a set row_hash = sha256(a.prev_hash || convert_to(private.audit_canonical(a), 'UTF8'))
  where a.entity_id = 'e';
select is(pg_temp.problems(), 'prev_hash:g', 'a re-hashed edit of the row before a gap is seen');
rollback to savepoint w;

-- A broken chain stops only the audit removal: the rest of the nightly step, and its error, stay.
savepoint n;
select set_config('cousj.retention_job', 'on', true);
delete from private.audit_log where entity_id = 'd';
select set_config('cousj.retention_job', '', true);
insert into private.job_runs (job, started_at) values ('old', now() - interval '100 days');
select private.job_privacy_retention(now());
select is((select count(*)::int from private.job_runs where job = 'old'), 0, 'old job runs still go');
select is((select error from private.job_runs where job = 'privacy-retention' order by id desc limit 1),
  'retention_audit_log: PT409', 'and the run records the broken chain');
rollback to savepoint n;

-- A later run removes a row that already stood after a gap, and records the new one.
select pg_temp.row_('e', 'user.view', timestamptz '2029-01-01 00:00+00');
delete from private.job_runs;
select is(private.purge_audit_log(timestamptz '2029-06-01 00:00+00'), 2, 'a later run purges c and d');
select is(pg_temp.names() || '/' || pg_temp.problems(), 'm e/', 'and the chain still verifies');
select * from finish();
rollback;
