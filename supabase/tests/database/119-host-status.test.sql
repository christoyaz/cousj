-- Issue 1353 (01 §14.5): the backup job writes the time of its last good run and the disk use to private.host_status,
-- and svc.ops_health returns them, since a function of the self-hosted runtime cannot read a mounted file. No client
-- and no server role writes or reads the table; only the host's own database session does. It all rolls back.
begin;
select plan(10);
set local search_path = "$user", public, extensions;

select ok((select c.relrowsecurity from pg_catalog.pg_class as c where c.oid = 'private.host_status'::regclass),
  'private.host_status has row level security on');
select is((
  select count(*)::int
  from unnest(array['anon', 'authenticated', 'service_role']) as r(role),
    unnest(array['select', 'insert', 'update', 'delete']) as p(privilege)
  where has_table_privilege(r.role, 'private.host_status', p.privilege)), 0,
  'no client or server role has a grant on it');

delete from private.host_status;
select is(svc.ops_health(now()) -> 'host',
  '{"backup_at": null, "disk_at": null, "disk_used_pct": null}'::jsonb, 'nothing reported: three nulls');

insert into private.host_status (name, at, pct) values ('disk', '2026-12-28 00:30:05+00', 49);
select is(svc.ops_health(now()) -> 'host',
  '{"backup_at": null, "disk_at": "2026-12-28T00:30:05Z", "disk_used_pct": 49}'::jsonb, 'the disk use alone');
insert into private.host_status (name, at) values ('backup_ok', '2026-12-28 00:41:00+00');
set local timezone = 'Asia/Beirut';
select is(svc.ops_health(now()) -> 'host',
  '{"backup_at": "2026-12-28T00:41:00Z", "disk_at": "2026-12-28T00:30:05Z", "disk_used_pct": 49}'::jsonb,
  'both, in UTC whatever the session time zone');

select throws_ok($$insert into private.host_status (name, at) values ('other', now())$$, '23514', null,
  'only the two names');
select throws_ok($$update private.host_status set pct = 101 where name = 'disk'$$, '23514', null,
  'a percentage is 0 to 100');
select throws_ok($$update private.host_status set pct = null where name = 'disk'$$, '23514', null,
  'the disk row has a percentage');
select throws_ok($$update private.host_status set pct = 5 where name = 'backup_ok'$$, '23514', null,
  'the backup row has none');
select is((select count(*)::int from private.host_status), 2, 'one row for each name');

select * from finish();
rollback;
