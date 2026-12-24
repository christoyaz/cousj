-- B24 part b (design 02 §7.1, §6.1.8, DM-2; 05 M01, M06, M09, M66, §6.1, §7.6; 08 §5.4 step 5, §5.10): the
-- two first-run reads. get_legal_document returns the current published text of a kind to a signed-in member
-- (the student's answer Q84 b: never to anon); get_my_account_state returns the caller's own account state, the
-- answer the boot runner routes on. Who may execute what is the generated matrix (supabase/tests/rpc/); this
-- file proves the behaviour and the `rules` rows of security/rpc-matrix.yaml. Fictitious people only (the
-- personas of 08 §7.1); everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(49);
set local search_path = "$user", public, extensions;

-- A persona's account id.
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona: its result as jsonb, or {state, message, detail, hint} when it raises. The
-- caller is the owner again afterwards.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
  v_hint text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail,
      v_hint = pg_exception_hint;
    v := jsonb_build_object('state', v_state, 'message', v_message,
      'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end,
      'hint', nullif(v_hint, ''));
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.doc(p_code text, p_kind text) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.get_legal_document(%L)', p_kind))
$$;
create function pg_temp.state(p_code text) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, 'select public.get_my_account_state()')
$$;
create function pg_temp.keys(p jsonb) returns text[]
language sql immutable as $$
  select array_agg(k order by k) from jsonb_object_keys(p) as k
$$;

-- get_legal_document (05 M06, M66; 02 §6.1.8)
select is(pg_temp.keys(pg_temp.doc('U-NEW', 'charter')),
  array['body_md', 'kind', 'published_at', 'title', 'version'],
  'get_legal_document returns the kind, version, title, body and published date, nothing else');
select is(pg_temp.doc('U-NEW', 'charter') - 'published_at',
  '{"kind": "charter", "version": "charter@v1", "title": "Community charter", "body_md": "The fixture charter."}'::jsonb,
  'a member not yet onboarded reads the current charter (the first run needs it)');
select is((pg_temp.doc('U-NEW', 'charter') ->> 'published_at')::timestamptz,
  (select d.published_at from public.legal_documents as d where d.kind = 'charter' and d.version = 'charter@v1'),
  'with its published date');
select is(pg_temp.doc('U-SUS', 'privacy_notice') ->> 'version', 'privacy@v1',
  'a suspended member reads the privacy notice (Q84 a)');
select is(pg_temp.doc('U-BAN', 'privacy_notice') ->> 'version', 'privacy@v1', 'so does a banned member (Q84 a)');
select is(pg_temp.doc('U-NEW', 'licences') ->> 'message', 'not_found',
  'a kind with only a draft and a text published later: not_found (rule no_published_version)');
select is(pg_temp.doc('U-NEW', 'wallet_terms') ->> 'message', 'not_found',
  'a kind never published: not_found (the fixtures publish live_location@v2 since B28 part 2a)');
select is(pg_temp.doc('U-NEW', 'terms'),
  '{"state": "PT400", "message": "invalid_input", "detail": {"field": "kind", "rule": "one_of"}, "hint": "errors.invalid_input"}'::jsonb,
  'an unknown kind: invalid_input (kind, one_of)');
select is(pg_temp.run_as('U-NEW', 'select public.get_legal_document(null)') -> 'detail',
  '{"field": "kind", "rule": "one_of"}'::jsonb, 'no kind: invalid_input (kind, one_of)');

insert into public.legal_documents (kind, version, title, body_md, published_at) values
  ('charter', 'charter@v2', 'Community charter', 'The second fixture charter.', now() - interval '1 day'),
  ('charter', 'charter@v3', 'Community charter', 'A draft.', null),
  ('charter', 'charter@v4', 'Community charter', 'Published tomorrow.', now() + interval '1 day');
select is(pg_temp.doc('U-ACC', 'charter') ->> 'version', 'charter@v2',
  'the newest published version is returned, never a draft or a text published later');
select is(pg_temp.doc('U-ACC', 'charter') ->> 'body_md', 'The second fixture charter.', 'with its own body');

-- get_my_account_state (02 §7.1; 05 §6.1, §7.6, M09; 08 §5.4 step 5)
select is(pg_temp.keys(pg_temp.state('U-DRV')),
  array['accept_invites', 'age_confirmed', 'deletion_due_at', 'deletion_requested_at', 'documents_awaiting', 'driver_attested',
    'locale', 'onboarded', 'onboarded_at', 'reason_code', 'roles', 'status', 'status_changed_at', 'suspended_until'],
  'get_my_account_state returns these fields only: no badge or badge_source, no IdP id, e-mail or account id');
select is(pg_temp.state('U-NEW') - 'status_changed_at',
  '{"status": "active", "suspended_until": null, "reason_code": null, "onboarded": false, "onboarded_at": null, "age_confirmed": false,
    "documents_awaiting": [{"kind": "charter", "version": "charter@v2"}, {"kind": "privacy_notice", "version": "privacy@v1"}],
    "driver_attested": false, "roles": [], "locale": "en", "accept_invites": true, "deletion_due_at": null, "deletion_requested_at": null}'::jsonb,
  'U-NEW: not onboarded, no 18+ attestation, both current texts awaiting, not a driver');
select is((pg_temp.state('U-NEW') ->> 'status_changed_at')::timestamptz,
  (select pp.status_changed_at from public.profile_private as pp where pp.user_id = pg_temp.uid('U-NEW')),
  'status_changed_at is the caller''s own');
select is(pg_temp.state('U-DRV') - 'onboarded_at' - 'status_changed_at',
  '{"status": "active", "suspended_until": null, "reason_code": null, "onboarded": true, "age_confirmed": true,
    "documents_awaiting": [{"kind": "charter", "version": "charter@v2"}], "driver_attested": true, "roles": [],
    "locale": "en", "accept_invites": true, "deletion_due_at": null, "deletion_requested_at": null}'::jsonb,
  'U-DRV: onboarded and a driver; charter@v2, a version it never accepted, is awaiting');
select is((pg_temp.state('U-DRV') ->> 'onboarded_at')::timestamptz,
  (select pp.onboarded_at from public.profile_private as pp where pp.user_id = pg_temp.uid('U-DRV')),
  'onboarded_at is the caller''s own stamp');
select is(pg_temp.state('U-ACC') -> 'driver_attested', 'false'::jsonb, 'U-ACC has no driver attestation');
select is(pg_temp.state('U-SUS') -> 'status', '"suspended"'::jsonb, 'U-SUS: suspended (05 M09)');
select is((pg_temp.state('U-SUS') ->> 'suspended_until')::timestamptz,
  (select pp.suspended_until from public.profile_private as pp where pp.user_id = pg_temp.uid('U-SUS')),
  'with the end of its suspension');
select is(pg_temp.state('U-BAN') -> 'status', '"banned"'::jsonb, 'U-BAN: banned (05 M09)');
select is(pg_temp.state('U-BAN') -> 'suspended_until', 'null'::jsonb, 'a ban has no end date');
select is(pg_temp.state('ADM') -> 'roles', '["admin"]'::jsonb, 'ADM reads its own role');
select is(pg_temp.state('MOD') -> 'roles', '["moderator"]'::jsonb, 'MOD reads its own role');
select is(pg_temp.state('U-UNR') -> 'roles', '[]'::jsonb, 'a member never reads another member''s role');
update public.profile_private set locale = 'fr', accept_invites = false where user_id = pg_temp.uid('U-REQ');
select is(pg_temp.state('U-REQ') -> 'locale', '"fr"'::jsonb, 'locale is the caller''s own preference');
select is(pg_temp.state('U-REQ') -> 'accept_invites', 'false'::jsonb, 'so is accept_invites');

-- An ended suspension reads active, the same answer as assert_active_member (03 §1.2).
update public.profile_private set suspended_until = now() - interval '1 minute'
where user_id = pg_temp.uid('U-SUS');
select is(pg_temp.state('U-SUS') -> 'status', '"active"'::jsonb,
  'a suspension that has ended reads active, as assert_active_member lets the member act');
select is(pg_temp.state('U-SUS') -> 'suspended_until', 'null'::jsonb, 'with no end date');

-- The first run: the state follows the writes of part a.
select is(pg_temp.run_as('U-NEW', $$select public.confirm_age_18(true) -> 'onboarded'$$), 'false'::jsonb,
  'U-NEW confirms 18+');
select is(pg_temp.state('U-NEW') -> 'age_confirmed', 'true'::jsonb, 'age_confirmed is now true');
select is(pg_temp.state('U-NEW') -> 'onboarded', 'false'::jsonb, 'and U-NEW is not onboarded yet');
select is(pg_temp.run_as('U-NEW', $$select public.accept_legal_document('charter', 'charter@v2') -> 'onboarded'$$),
  'false'::jsonb, 'U-NEW accepts the current charter');
select is(pg_temp.state('U-NEW') -> 'documents_awaiting',
  '[{"kind": "privacy_notice", "version": "privacy@v1"}]'::jsonb, 'only the privacy notice is awaiting');
select is(pg_temp.run_as('U-NEW', $$select public.accept_legal_document('privacy_notice', 'privacy@v1') -> 'onboarded'$$),
  'true'::jsonb, 'U-NEW accepts the privacy notice and is onboarded');
select is(pg_temp.state('U-NEW') - 'onboarded_at' - 'status_changed_at' - 'locale' - 'accept_invites' - 'roles'
    - 'deletion_requested_at' - 'deletion_due_at' - 'status' - 'suspended_until' - 'reason_code',
  '{"onboarded": true, "age_confirmed": true, "documents_awaiting": [], "driver_attested": false}'::jsonb,
  'the state now says onboarded, nothing awaiting');
select isnt(pg_temp.state('U-NEW') -> 'onboarded_at', 'null'::jsonb, 'with its onboarded_at stamp');

-- A consent withdrawn or an attestation that no longer holds.
insert into public.consents (user_id, purpose, action, text_version)
values (pg_temp.uid('U-ACC'), 'privacy_notice', 'withdraw', 'privacy@v1');
select is(pg_temp.state('U-ACC') -> 'documents_awaiting',
  '[{"kind": "charter", "version": "charter@v2"}, {"kind": "privacy_notice", "version": "privacy@v1"}]'::jsonb,
  'a withdrawn consent is awaiting again: only the latest consent row counts');
update public.attestations set withdrawn_at = now()
where user_id = pg_temp.uid('U-ACC') and kind = 'age_18_plus';
select is(pg_temp.state('U-ACC') -> 'age_confirmed', 'false'::jsonb, 'a withdrawn 18+ attestation is not confirmed');
update public.attestations set withdrawn_at = now()
where user_id = pg_temp.uid('U-DRV') and kind = 'age_18_plus';
select is(pg_temp.state('U-DRV') -> 'age_confirmed', 'false'::jsonb,
  'U-DRV withdrew its 18+ attestation: not confirmed, though its driver attestation is live');
select is(pg_temp.state('U-DRV') -> 'driver_attested', 'true'::jsonb, 'and that driver attestation still holds');
update public.attestations set valid_until = now() - interval '1 minute'
where user_id = pg_temp.uid('U-DRV') and kind = 'driver_licence_insurance';
select is(pg_temp.state('U-DRV') -> 'driver_attested', 'false'::jsonb, 'an expired driver attestation is not attested');
update public.attestations set valid_until = now() + interval '1 month', text_version = 'driver_licence_insurance@v0'
where user_id = pg_temp.uid('U-DRV') and kind = 'driver_licence_insurance';
select is(pg_temp.state('U-DRV') -> 'driver_attested', 'false'::jsonb,
  'one of an older wording is not attested: M08 asks again (05 M08, S0-81)');

-- No published text: the kind stays awaiting with no version, so the first run fails closed.
update public.legal_documents set published_at = null where kind = 'privacy_notice';
select is(pg_temp.state('U-PIN') -> 'documents_awaiting',
  '[{"kind": "charter", "version": "charter@v2"}, {"kind": "privacy_notice", "version": null}]'::jsonb,
  'a kind with no published version is awaiting with version null');
select is(pg_temp.doc('U-PIN', 'privacy_notice') ->> 'message', 'not_found', 'and get_legal_document finds none');

-- The newest is the latest published_at, never the largest version text (charter@v10 sorts before charter@v9).
insert into public.legal_documents (kind, version, title, body_md, published_at) values
  ('charter', 'charter@v9', 'Community charter', 'The ninth fixture charter.', now() - interval '12 hours'),
  ('charter', 'charter@v10', 'Community charter', 'The tenth fixture charter.', now() - interval '6 hours');
select is(pg_temp.doc('U-PIN', 'charter') ->> 'version', 'charter@v10',
  'charter@v10, published after charter@v9, is the current charter');
select is(pg_temp.state('U-PIN') -> 'documents_awaiting' -> 0, '{"kind": "charter", "version": "charter@v10"}'::jsonb,
  'and it is the version awaiting');

-- Deleting (rule account_deleting): both reads refuse, as assert_not_deleted does (03 §1.2).
update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid('U-PAST');
select is(pg_temp.state('U-PAST'),
  '{"state": "PT403", "message": "account_inactive", "detail": {"reason": "deleting"}, "hint": "errors.account_inactive"}'::jsonb,
  'get_my_account_state: account_inactive (deleting)');
select is(pg_temp.doc('U-PAST', 'charter'),
  '{"state": "PT403", "message": "account_inactive", "detail": {"reason": "deleting"}, "hint": "errors.account_inactive"}'::jsonb,
  'get_legal_document: account_inactive (deleting)');

-- Reads only: neither function writes.
select is(
  (select pg_catalog.array_agg(p.provolatile::text order by p.proname) from pg_catalog.pg_proc as p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('get_legal_document', 'get_my_account_state')),
  array['s', 's'], 'both functions are STABLE');

select * from finish();
rollback;
