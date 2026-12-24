-- B11 part a (design 02 §6.1.5, §6.1.7, §6.1.8, §6.2.1, §6.2.2, §6.7.1, §5.3, §12.3, §14.1; 03 §1.1, §8.1;
-- 08 P1.4): the shape of the member, block and place tables, their constraints, keys and policies, the
-- block helpers' truth table, the campus reference rows of supabase/seed.sql, and the catalogue checks
-- T-GRANT-1, T-GRANT-3, T-FN-1 and T-SEC-1..3. Who reads which row is the generated matrix
-- (supabase/tests/rls/public.<table>.test.sql). Fictitious people only; everything rolls back.
begin;
select plan(101);
set local search_path = "$user", public, extensions;

-- name type [not null] [default …] [identity], in column order.
create function pg_temp.columns_of(p_table regclass) returns text[]
language sql stable as $$
  select array_agg(
    a.attname || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod)
      || case when a.attnotnull then ' not null' else '' end
      || coalesce(' default ' || pg_catalog.pg_get_expr(d.adbin, d.adrelid), '')
      || case when a.attidentity <> '' then ' identity' else '' end
    order by a.attnum)
  from pg_catalog.pg_attribute as a
  left join pg_catalog.pg_attrdef as d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped
$$;
-- The foreign key on one column: '<referenced table> <on delete: c cascade, n set null, r restrict, a none>'.
create function pg_temp.fk_of(p_table regclass, p_column text) returns text
language sql stable as $$
  select c.confrelid::regclass::text || ' ' || c.confdeltype::text
  from pg_catalog.pg_constraint as c
  join pg_catalog.pg_attribute as a on a.attrelid = c.conrelid and a.attname = p_column
  where c.conrelid = p_table and c.contype = 'f' and c.conkey = array[a.attnum]
$$;

-- Columns, exactly as 02 §6 names and types them.
select is(pg_temp.columns_of('public.attestations'), array[
  'id uuid not null default gen_random_uuid()', 'user_id uuid not null', 'kind attestation_kind not null',
  'text_version text not null', 'attested_at timestamp with time zone not null default now()',
  'valid_until timestamp with time zone', 'withdrawn_at timestamp with time zone'],
  'attestations has the columns of 02 §6.1.5');
select is(pg_temp.columns_of('public.consents'), array[
  'id bigint not null identity', 'user_id uuid not null', 'purpose consent_purpose not null',
  'action consent_action not null', 'text_version text not null', 'source text not null default ''app''::text',
  'created_at timestamp with time zone not null default now()'],
  'consents has the columns of 02 §6.1.7');
select is(pg_temp.columns_of('public.legal_documents'), array[
  'id uuid not null default gen_random_uuid()', 'kind legal_document_kind not null', 'version text not null',
  'title text not null', 'body_md text not null', 'requires_reacceptance boolean not null default false',
  'published_at timestamp with time zone', 'created_by uuid',
  'created_at timestamp with time zone not null default now()'],
  'legal_documents has the columns of 02 §6.1.8');
select is(pg_temp.columns_of('public.blocks'), array[
  'blocker_id uuid not null', 'blocked_id uuid not null', 'created_at timestamp with time zone not null default now()'],
  'blocks has the columns of 02 §6.7.1');
select is(pg_temp.columns_of('public.campuses'), array[
  'id uuid not null default gen_random_uuid()', 'code text not null', 'name text not null',
  'short_name text not null', 'aliases text[] not null default ''{}''::text[]', 'address text not null',
  'location geography(Point,4326) not null', 'geofence geography(Polygon,4326)',
  'timezone text not null default ''Asia/Beirut''::text', 'active boolean not null default false',
  'sort smallint not null default 0', 'updated_at timestamp with time zone not null default now()'],
  'campuses has the columns of 02 §6.2.1 (geofence nullable, a new row closed)');
select is(pg_temp.columns_of('public.places'), array[
  'id uuid not null default gen_random_uuid()', 'name text not null', 'kind place_kind not null',
  'location geography(Point,4326) not null', 'locality text not null', 'district text not null', 'campus_id uuid',
  'active boolean not null default true', 'created_at timestamp with time zone not null default now()',
  'updated_at timestamp with time zone not null default now()'],
  'places has the columns of 02 §6.2.2');
select is(pg_temp.fk_of('public.faculties', 'campus_id'), 'campuses n', 'faculties.campus_id → campuses, set null (02 §6.1.9)');
select is(pg_temp.fk_of('public.profiles', 'home_campus_id'), 'campuses n', 'profiles.home_campus_id → campuses, set null (02 §6.1.1)');

-- Keys, foreign keys and indexes.
select col_is_pk('public', 'blocks', array['blocker_id', 'blocked_id'], 'blocks has the primary key (blocker_id, blocked_id)');
select col_is_pk('public', 'consents', 'id', 'consents has the identity primary key');
select is(pg_temp.fk_of('public.attestations', 'user_id'), 'profiles c', 'attestations.user_id → profiles, cascade');
select is(pg_temp.fk_of('public.blocks', 'blocker_id'), 'profiles c', 'blocks.blocker_id → profiles, cascade');
select is(pg_temp.fk_of('public.blocks', 'blocked_id'), 'profiles c', 'blocks.blocked_id → profiles, cascade');
select is(pg_temp.fk_of('public.legal_documents', 'created_by'), 'profiles n', 'legal_documents.created_by → profiles, set null');
select is(pg_temp.fk_of('public.places', 'campus_id'), 'campuses c', 'places.campus_id → campuses, cascade');
select is(
  (select count(*)::int from pg_catalog.pg_constraint where conrelid = 'public.consents'::regclass and contype = 'f'),
  0, 'consents has no foreign key: the proof outlives the account (02 §6.1.7)');
select has_index('public', 'consents', 'consents_user_id_purpose_created_at_idx', 'consents (user_id, purpose, created_at desc)');
select has_index('public', 'legal_documents', 'legal_documents_kind_published_at_idx', 'legal_documents (kind, published_at desc) where published');
select has_index('public', 'blocks', 'blocks_blocked_id_blocker_id_idx', 'blocks (blocked_id, blocker_id), the mirror of the key');
select has_index('public', 'campuses', 'campuses_location_idx', 'campuses GiST (location)');
select has_index('public', 'campuses', 'campuses_geofence_idx', 'campuses GiST (geofence)');
select has_index('public', 'places', 'places_location_idx', 'places GiST (location) where active');
select has_index('public', 'places', 'places_search_key_idx', 'places GIN trigram on search_key(name, locality)');
select has_trigger('public', 'places', 'places_touch', 'places keeps updated_at');

-- RLS: exactly one permissive select policy per table, for authenticated (02 §6.14); none for anon.
select is(
  (select array_agg(p.tablename || ' ' || p.policyname || ' ' || p.permissive || ' ' || p.cmd || ' ' || p.roles::text order by p.tablename)
   from pg_catalog.pg_policies as p
   where p.schemaname = 'public' and p.tablename in ('attestations', 'blocks', 'campuses', 'consents', 'legal_documents', 'places')),
  array['attestations attestations_select PERMISSIVE SELECT {authenticated}',
        'blocks blocks_select PERMISSIVE SELECT {authenticated}',
        'campuses campuses_select PERMISSIVE SELECT {authenticated}',
        'consents consents_select PERMISSIVE SELECT {authenticated}',
        'legal_documents legal_documents_select PERMISSIVE SELECT {authenticated}',
        'places places_select PERMISSIVE SELECT {authenticated}'],
  'one select policy per table, to authenticated only');

-- Grants: select on every column for members (02 §6); home_campus_id stays outside the profiles grant.
select ok(has_table_privilege('authenticated', t, 'select'), 'authenticated may select every column of ' || t)
  from unnest(array['public.attestations', 'public.consents', 'public.blocks',
    'public.campuses', 'public.places']) as t;
-- A legal text's author is not a member's to read (the student, Thu 24 Dec 2026).
select is((select array_agg(a.attname::text order by a.attnum) from pg_attribute as a
    where a.attrelid = 'public.legal_documents'::regclass and a.attnum > 0 and not a.attisdropped
      and has_column_privilege('authenticated', a.attrelid, a.attnum, 'select')),
  array['id', 'kind', 'version', 'title', 'body_md', 'requires_reacceptance', 'published_at', 'created_at'],
  'authenticated may select every column of public.legal_documents but created_by');
select ok(has_column_privilege('authenticated', 'public.faculties', 'campus_id', 'select'), 'faculties.campus_id is readable (the table grant)');
select ok(not has_column_privilege('authenticated', 'public.profiles', 'home_campus_id', 'select'), 'profiles.home_campus_id is not granted (only get_my_profile returns it)');

-- Fictitious members for the constraint checks.
insert into auth.users (id, email) values
  ('b1100000-0000-4000-8000-000000000001', 'b11.one@net.demo.usj.test'),
  ('b1100000-0000-4000-8000-000000000002', 'b11.two@net.demo.usj.test'),
  ('b1100000-0000-4000-8000-000000000003', 'b11.three@net.demo.usj.test');
insert into public.profiles (id, first_name, last_name) values
  ('b1100000-0000-4000-8000-000000000001', 'Rita', 'Fixture'),
  ('b1100000-0000-4000-8000-000000000002', 'Sami', 'Fixture'),
  ('b1100000-0000-4000-8000-000000000003', 'Dina', 'Fixture');

-- attestations: one live row per kind; a withdrawn one makes room for a new one.
insert into public.attestations (user_id, kind, text_version) values ('b1100000-0000-4000-8000-000000000001', 'age_18_plus', 'age_18_plus@v1');
select throws_ok($$insert into public.attestations (user_id, kind, text_version) values ('b1100000-0000-4000-8000-000000000001', 'age_18_plus', 'age_18_plus@v1')$$,
  '23505', null, 'one live attestation per (user, kind)');
update public.attestations set withdrawn_at = now() where user_id = 'b1100000-0000-4000-8000-000000000001';
select lives_ok($$insert into public.attestations (user_id, kind, text_version) values ('b1100000-0000-4000-8000-000000000001', 'age_18_plus', 'age_18_plus@v2')$$,
  'a withdrawn attestation leaves room for a new one');

-- consents: append-only (DM-12), the source list, no link to the account.
insert into public.consents (user_id, purpose, action, text_version) values ('b1100000-0000-4000-8000-000000000001', 'charter', 'grant', 'charter@v1');
select is((select source from public.consents where user_id = 'b1100000-0000-4000-8000-000000000001'), 'app', 'a consent comes from the app by default');
select throws_ok($$insert into public.consents (user_id, purpose, action, text_version, source) values ('b1100000-0000-4000-8000-000000000001', 'charter', 'grant', 'charter@v1', 'api')$$,
  '23514', null, 'a consent source is app, console or system');
select throws_ok($$update public.consents set action = 'withdraw' where user_id = 'b1100000-0000-4000-8000-000000000001'$$,
  'PT403', 'forbidden', 'T-APPEND-1: a consent row is never updated, not even by the owner');
select throws_ok($$delete from public.consents where user_id = 'b1100000-0000-4000-8000-000000000001'$$,
  'PT403', 'forbidden', 'T-APPEND-1: a consent row is never deleted outside the retention job');
select throws_ok($$truncate public.consents$$, 'PT403', 'forbidden', 'T-APPEND-1: consents is never truncated');
savepoint retention;
set local cousj.retention_job = 'on';
select lives_ok($$delete from public.consents where user_id = 'b1100000-0000-4000-8000-000000000001'$$,
  'the retention job may delete consent rows');
rollback to savepoint retention;

-- legal_documents: the version format, the title, the body size, one row per (kind, version).
insert into public.legal_documents (kind, version, title, body_md, created_by)
values ('charter', 'charter_test@v1', 'Charter (test)', 'The test charter.', 'b1100000-0000-4000-8000-000000000002');
select throws_ok($$insert into public.legal_documents (kind, version, title, body_md) values ('charter', 'charter_test@v1', 'Again', 'x')$$,
  '23505', null, 'one legal document per (kind, version)');
select throws_ok($$insert into public.legal_documents (kind, version, title, body_md) values ('charter', 'Charter v2', 'Charter', 'x')$$,
  '23514', null, 'a version is <key>@v<n>');
select throws_ok($$insert into public.legal_documents (kind, version, title, body_md) values ('charter', 'charter_test@v3', '', 'x')$$,
  '23514', null, 'a title is clean text of 1 to 120 characters');
select throws_ok($$insert into public.legal_documents (kind, version, title, body_md) values ('charter', 'charter_test@v4', 'Charter', repeat('x', 100001))$$,
  '23514', null, 'a body is at most 100,000 characters');
select is((select published_at is null and not requires_reacceptance from public.legal_documents where version = 'charter_test@v1'), true,
  'a new legal document is a draft that asks for no re-acceptance');

-- blocks: never oneself, once per pair.
insert into public.blocks (blocker_id, blocked_id) values ('b1100000-0000-4000-8000-000000000001', 'b1100000-0000-4000-8000-000000000002');
select throws_ok($$insert into public.blocks (blocker_id, blocked_id) values ('b1100000-0000-4000-8000-000000000003', 'b1100000-0000-4000-8000-000000000003')$$,
  '23514', null, 'a member cannot block themself');
select throws_ok($$insert into public.blocks (blocker_id, blocked_id) values ('b1100000-0000-4000-8000-000000000001', 'b1100000-0000-4000-8000-000000000002')$$,
  '23505', null, 'a pair is blocked once');

-- The block helpers (02 §5.3, 03 §1.2): both directions; the RLS wrapper answers only for the caller.
select is(private.block_set('b1100000-0000-4000-8000-000000000001'), array['b1100000-0000-4000-8000-000000000002']::uuid[], 'block_set: the blocker''s set holds the blocked member');
select is(private.block_set('b1100000-0000-4000-8000-000000000002'), array['b1100000-0000-4000-8000-000000000001']::uuid[], 'block_set: the blocked member''s set holds the blocker');
select is(private.block_set('b1100000-0000-4000-8000-000000000003'), '{}'::uuid[], 'block_set: empty, not null, for a member with no block');
select ok(private.is_blocked_between('b1100000-0000-4000-8000-000000000001', 'b1100000-0000-4000-8000-000000000002'), 'is_blocked_between: the blocker''s direction');
select ok(private.is_blocked_between('b1100000-0000-4000-8000-000000000002', 'b1100000-0000-4000-8000-000000000001'), 'is_blocked_between: the other direction');
select ok(not private.is_blocked_between('b1100000-0000-4000-8000-000000000001', 'b1100000-0000-4000-8000-000000000003'), 'is_blocked_between: false without a block');
select ok(
  (select bool_and(p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""']) from pg_catalog.pg_proc as p
   where p.oid in ('private.block_set(uuid)'::regprocedure, 'private.is_blocked_between(uuid, uuid)'::regprocedure, 'private.rls_block_set()'::regprocedure)),
  'the block helpers are stable SECURITY DEFINER with search_path = '''' (02 §5.1)');
savepoint as_member;
select set_config('request.jwt.claims', '{"sub": "b1100000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select is(private.rls_block_set(), array['b1100000-0000-4000-8000-000000000001']::uuid[], 'rls_block_set is block_set of the caller (the blocked side)');
select is(not (null::uuid = any ((select private.rls_block_set())::uuid[])), null::boolean,
  'with a block, a null x gives null in the block predicate (refused; 02 §5.3)');
select is((select count(*)::int from public.blocks), 0, 'the blocked member never reads the block row (02 §6.7.1)');
reset role;
select set_config('request.jwt.claims', '{"sub": "b1100000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is(private.rls_block_set(), '{}'::uuid[], 'rls_block_set is empty for a caller with no block');
select is(not (null::uuid = any ((select private.rls_block_set())::uuid[])), true,
  'with no block, a null x passes the block predicate (02 §5.3: a nullable column needs its own guard)');
reset role;
rollback to savepoint as_member;

-- campuses and places: the constraints of 02 §6.2.
select throws_ok($$insert into public.campuses (code, name, short_name, address, location) values ('cst', 'x', 'x', 'x', 'SRID=4326;POINT(35.5 33.8)')$$,
  '23514', null, 'a campus code is upper case, 2 to 6 letters, with an optional suffix');
select throws_ok($$insert into public.campuses (code, name, short_name, address, location) values ('CST', 'x', 'x', 'x', 'SRID=4326;POINT(35.5 33.8)')$$,
  '23505', null, 'a campus code is unique');
select throws_ok($$insert into public.campuses (code, name, short_name, address, location) values ('TSTA', 'x', repeat('x', 41), 'x', 'SRID=4326;POINT(35.5 33.8)')$$,
  '23514', null, 'a short name is clean text of at most 40 characters');
select throws_ok($$insert into public.campuses (code, name, short_name, address, location) values ('TSTE', '', 'x', 'x', 'SRID=4326;POINT(35.5 33.8)')$$,
  '23514', null, 'a campus name is clean text, never empty (02 §1.2)');
select throws_ok($$insert into public.campuses (code, name, short_name, address, location) values ('TSTF', repeat('x', 121), 'x', 'x', 'SRID=4326;POINT(35.5 33.8)')$$,
  '23514', null, 'a campus name is at most 120 characters (06 §9.7)');
select throws_ok($$insert into public.campuses (code, name, short_name, address, location) values ('TSTG', 'x', 'x', chr(7), 'SRID=4326;POINT(35.5 33.8)')$$,
  '23514', null, 'a campus address is clean text, no control character (02 §1.2)');
select throws_ok($$insert into public.campuses (code, name, short_name, address, location) values ('TSTH', 'x', 'x', repeat('x', 201), 'SRID=4326;POINT(35.5 33.8)')$$,
  '23514', null, 'a campus address is at most 200 characters (06 §9.7)');
select throws_ok($$insert into public.campuses (code, name, short_name, address, location, aliases) values ('TSTB', 'x', 'x', 'x', 'SRID=4326;POINT(35.5 33.8)', '{A,B,C,D,E,F}')$$,
  '23514', null, 'a campus has at most 5 aliases');
select throws_ok($$insert into public.campuses (code, name, short_name, address, location, timezone) values ('TSTC', 'x', 'x', 'x', 'SRID=4326;POINT(35.5 33.8)', 'Europe/Paris')$$,
  '23514', null, 'every campus is in Asia/Beirut in v1');
insert into public.campuses (code, name, short_name, address, location) values ('TSTD', 'Test campus', 'Test', 'Nowhere', 'SRID=4326;POINT(35.5 33.8)');
select is((select active from public.campuses where code = 'TSTD'), false, 'a new campus starts closed (02 §6.2.1)');
select throws_ok($$insert into public.places (name, kind, location, locality, district) values ('Gate', 'campus_gate', 'SRID=4326;POINT(35.5 33.8)', 'Test', 'Metn')$$,
  '23514', null, 'a campus gate names its campus');
select throws_ok($$insert into public.places (name, kind, location, locality, district, campus_id) select 'Corner', 'landmark', 'SRID=4326;POINT(35.5 33.8)', 'Test', 'Metn', id from public.campuses where code = 'TSTD'$$,
  '23514', null, 'only a campus gate names a campus');
select throws_ok($$insert into public.places (name, kind, location, locality, district) values ('Corner', 'landmark', 'SRID=4326;POINT(35.5 33.8)', 'Test', 'Jbeil')$$,
  '23514', null, 'a district is one of the listed ones');
select throws_ok($$insert into public.places (name, kind, location, locality, district) values (repeat('x', 121), 'landmark', 'SRID=4326;POINT(35.5 33.8)', 'Test', 'Metn')$$,
  '23514', null, 'a place name is clean text of at most 120 characters');
select throws_ok($$insert into public.places (name, kind, location, locality, district) values ('Corner', 'landmark', 'SRID=4326;POINT(35.5 33.8)', 'Kaslik' || chr(7), 'Metn')$$,
  '23514', null, 'a locality is clean text, no control character (02 §1.2)');
insert into public.places (name, kind, location, locality, district, campus_id)
select 'Test gate', 'campus_gate', 'SRID=4326;POINT(35.5 33.8)', 'Test', 'Metn', id from public.campuses where code = 'TSTD';
insert into public.faculties (code, name, kind, campus_id) select 'B11TST', 'Test faculty', 'faculty', id from public.campuses where code = 'TSTD';
update public.profiles set home_campus_id = (select id from public.campuses where code = 'TSTD') where id = 'b1100000-0000-4000-8000-000000000003';
delete from public.campuses where code = 'TSTD';
select is((select count(*)::int from public.places where name = 'Test gate'), 0, 'a campus''s gates go with it (cascade)');
select is((select campus_id from public.faculties where code = 'B11TST'), null, 'a faculty outlives its campus (set null)');
select is((select home_campus_id from public.profiles where id = 'b1100000-0000-4000-8000-000000000003'), null, 'a member''s home campus is cleared with the campus (set null)');

-- Account deletion: attestations and blocks go with the profile; consents stay; a legal text keeps its row.
delete from auth.users where id in ('b1100000-0000-4000-8000-000000000001', 'b1100000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.attestations where user_id = 'b1100000-0000-4000-8000-000000000001'), 0, 'attestations go with the account (cascade)');
select is((select count(*)::int from public.blocks where blocker_id = 'b1100000-0000-4000-8000-000000000001'), 0, 'blocks go with the account (cascade)');
select is((select count(*)::int from public.consents where user_id = 'b1100000-0000-4000-8000-000000000001'), 1, 'consents stay after the account, for the retention job (02 §6.1.7)');
select is((select created_by from public.legal_documents where version = 'charter_test@v1'), null, 'a legal document keeps its row when its author goes (set null)');

-- The campus reference rows (02 §14.1, docs/design/campuses.json; S0-30): 9 rows, all active, in USJ's order.
select is((select array_agg(code order by sort) from public.campuses),
  array['CSM', 'CFDSS', 'CST', 'CSH', 'CIS', 'CLN', 'CLS', 'CZB', 'CZB-TAA'], 'the 9 campuses of 02 §14.1, in USJ''s order');
select is((select array_agg(sort order by sort) from public.campuses), array[1, 2, 3, 4, 5, 6, 7, 8, 9]::smallint[], 'sort is the row number');
select ok((select bool_and(active and timezone = 'Asia/Beirut') from public.campuses), 'every campus is active, in Asia/Beirut');
select is((select array_agg(code || ' ' || round(st_y(location::geometry)::numeric, 7) || ' ' || round(st_x(location::geometry)::numeric, 7) order by sort) from public.campuses),
  array['CSM 33.8826257 35.5120021', 'CFDSS 33.8902270 35.5084820', 'CST 33.8653638 35.5635492',
        'CSH 33.8809995 35.5116344', 'CIS 33.8801981 35.5144745', 'CLN 34.4010240 35.8307230',
        'CLS 33.5707822 35.3965499', 'CZB 33.8577297 35.8838517', 'CZB-TAA 33.7981015 35.8703168'],
  'each reference point is the lat and lon of campuses.json');
select is((select array_agg(code order by sort) from public.campuses where geofence is not null),
  array['CSM', 'CST', 'CSH', 'CIS', 'CLS'], 'an OSM outline for CSM, CST, CSH, CIS and CLS; null (the 300 m circle) elsewhere');
select ok((select bool_and(st_isvalid(geofence::geometry) and st_covers(geofence, location)) from public.campuses where geofence is not null),
  'each outline is a valid polygon around its reference point');
select is((select array_agg(code || ' ' || aliases::text order by sort) from public.campuses where cardinality(aliases) > 0),
  array['CFDSS {CSS}'], 'only CFDSS has an alias, CSS (campuses.md Q10)');
select is((select array_agg(code || ' | ' || short_name || ' | ' || name order by sort) from public.campuses), array[
  'CSM | CSM Medical Sciences | Medical Sciences Campus',
  'CFDSS | CFDSS Huvelin | François Debbané Social Sciences Campus',
  'CST | CST Mar Roukoz | Science and Technology Campus',
  'CSH | CSH Humanities | Humanities Campus',
  'CIS | CIS Innovation & Sport | Innovation and Sports Campus',
  'CLN | CLN Ras Maska | North Lebanon Campus',
  'CLS | CLS Bramieh, Saida | South Lebanon Campus - Rev. Fr. André Masse, SJ',
  'CZB | CZB Hazerta, Zahle | Zahle and Beqaa Campus (Hazerta)',
  'CZB-TAA | CZB Taanayel | Zahle and Beqaa Campus - Taanayel site'],
  'short names and English names are those of campuses.json');
select ok((select bool_and(char_length(address) > 0) from public.campuses), 'every campus has its catalogue address');
select is((select count(*)::int from public.places where kind = 'campus_gate'), 0, 'no campus gate is seeded: none is confirmed (campuses.md Q1)');

-- T-GRANT-1 (02 §12.3, DM-2): anon reaches exactly one object of ours, get_public_config().
select is(
  (select count(*)::int from pg_catalog.pg_class as c join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
   where n.nspname in ('public', 'private', 'svc', 'wallet') and c.relkind in ('r', 'p', 'v', 'm', 'f')
     and (has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger')
          or has_any_column_privilege('anon', c.oid, 'select, insert, update, references'))),
  0, 'T-GRANT-1: anon holds no privilege on any table, view or column of ours');
select is(
  (select count(*)::int from pg_catalog.pg_class as c join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
   where n.nspname in ('public', 'private', 'svc', 'wallet') and c.relkind = 'S'
     and case when c.relkind = 'S' then has_sequence_privilege('anon', c.oid, 'usage, select, update') else false end),
  0, 'T-GRANT-1: anon holds no privilege on any sequence of ours');
select is(
  (select array_agg(p.oid::regprocedure::text order by 1) from pg_catalog.pg_proc as p join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private', 'svc', 'wallet') and has_function_privilege('anon', p.oid, 'execute')
     and not exists (select 1 from pg_catalog.pg_depend as d where d.classid = 'pg_catalog.pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')),
  array['get_public_config()'], 'T-GRANT-1, T-SEC-2: anon executes get_public_config() and nothing else of ours');

select is(
  (select array_agg(n.nspname || case when has_schema_privilege('anon', n.oid, 'create') then ' create' else ' usage' end order by n.nspname)
   from pg_catalog.pg_namespace as n
   where n.nspname in ('public', 'private', 'svc', 'wallet')
     and (has_schema_privilege('anon', n.oid, 'usage') or has_schema_privilege('anon', n.oid, 'create'))),
  array['public usage'], 'T-GRANT-1: anon holds usage on public alone (for get_public_config()), no other schema grant of ours');

-- T-GRANT-3 (02 §12.3): service_role holds no table privilege anywhere in our schemas.
select is(
  (select count(*)::int from pg_catalog.pg_class as c join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
   where n.nspname in ('public', 'private', 'svc', 'wallet') and c.relkind in ('r', 'p', 'v', 'm', 'f')
     and (has_table_privilege('service_role', c.oid, 'select, insert, update, delete, truncate, references, trigger')
          or has_any_column_privilege('service_role', c.oid, 'select, insert, update, references'))),
  0, 'T-GRANT-3: service_role holds no table or column privilege of ours');

-- T-SEC-1 (03 §8.1) and T-FN-1 (02 §12.3): every public function, and every SECURITY DEFINER function of
-- ours, is SECURITY DEFINER with search_path = ''.
select is(
  (select count(*)::int from pg_catalog.pg_proc as p join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
   where n.nspname = 'public' and not (p.prosecdef and coalesce(p.proconfig @> array['search_path=""'], false))
     and not exists (select 1 from pg_catalog.pg_depend as d where d.classid = 'pg_catalog.pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')),
  0, 'T-SEC-1: every public function is SECURITY DEFINER with search_path = ''''');
select is(
  (select count(*)::int from pg_catalog.pg_proc as p join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private', 'svc', 'wallet') and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'], false)),
  0, 'T-FN-1: every SECURITY DEFINER function of ours has search_path = ''''');

-- T-SEC-2 (03 §8.1), T-FN-2: authenticated executes nothing in svc, and in private only the rls_* helpers.
select is(
  (select count(*)::int from pg_catalog.pg_proc as p join pg_catalog.pg_namespace as n on n.oid = p.pronamespace
   where has_function_privilege('authenticated', p.oid, 'execute')
     and (n.nspname in ('svc', 'wallet') or (n.nspname = 'private' and p.proname !~ '^rls_'))),
  0, 'T-SEC-2: authenticated executes nothing in svc or wallet, and only the rls_* helpers in private');

-- T-SEC-3 (03 §8.1, 02 DM-1): no client role writes any table of ours, truncate and column grants included.
select is(
  (select count(*)::int from pg_catalog.pg_class as c join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
   cross join unnest(array['anon', 'authenticated']) as r (role)
   where n.nspname in ('public', 'private', 'svc', 'wallet') and c.relkind in ('r', 'p', 'v', 'm', 'f')
     and (has_table_privilege(r.role, c.oid, 'insert, update, delete, truncate')
          or has_any_column_privilege(r.role, c.oid, 'insert, update'))),
  0, 'T-SEC-3: anon and authenticated hold no write privilege on any table of ours');

select * from finish();
rollback;
