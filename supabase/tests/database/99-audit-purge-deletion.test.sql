-- B43 (08 §20.4; the decisions log of 24 Dec): the audit purge keeps a member's `account.deleted` row while that
-- member still has consent records, which private.job_retention_consents dates by it. Rolled back.
begin;
lock table private.job_runs in share mode;
select plan(5);

-- Start from an empty log (the job's own exception to the append-only guard), inside this transaction.
select set_config('cousj.retention_job', 'on', true);
delete from private.audit_log;
select set_config('cousj.retention_job', '', true);

create function pg_temp.now_() returns timestamptz language sql immutable as $$ select timestamptz '2028-06-01 00:00+00' $$;
create function pg_temp.id_(p_n integer) returns uuid language sql immutable as $$
  select ('b4392000-0000-4000-8000-00000000000' || p_n)::uuid
$$;
create function pg_temp.row_(p_action text, p_user integer, p_at timestamptz) returns void language sql as $$
  insert into private.audit_log (at, actor_kind, action, entity, entity_id)
  values (p_at, 'system', p_action, 'user', pg_temp.id_(p_user)::text)
$$;
create function pg_temp.left_() returns text language sql as $$
  select coalesce(string_agg(action || ':' || right(entity_id, 1), ' ' order by id), '') from private.audit_log
$$;

-- Member 1 still has a consent record, member 2 has none. The last row is young and keeps the head.
insert into public.consents (user_id, purpose, action, text_version)
values (pg_temp.id_(1), 'live_location', 'withdraw', 'v1');
select pg_temp.row_('account.deleted', 1, timestamptz '2027-01-01 00:00+00');
select pg_temp.row_('account.deleted', 2, timestamptz '2027-01-01 00:00+00');
select pg_temp.row_('user.view', 1, timestamptz '2027-01-01 00:00+00');
select pg_temp.row_('user.view', 3, timestamptz '2028-05-01 00:00+00');

select private.purge_audit_log(pg_temp.now_()) \g /dev/null
select is(pg_temp.left_(), 'account.deleted:1 user.view:3',
  'the deletion row of a member with consents stays; the others older than 12 months go');
select is((select count(*)::int from private.verify_audit_chain()), 0, 'the chain still verifies');

-- Once the consents are gone, the next night takes the row.
select set_config('cousj.retention_job', 'on', true);
delete from public.consents where user_id = pg_temp.id_(1);
select set_config('cousj.retention_job', '', true);
select is(private.purge_audit_log(pg_temp.now_()), 1, 'then the row is removed');
select is(pg_temp.left_(), 'user.view:3', 'and only the young row is left');
select is((select count(*)::int from private.verify_audit_chain()), 0, 'and the chain still verifies');

select * from finish();
rollback;
