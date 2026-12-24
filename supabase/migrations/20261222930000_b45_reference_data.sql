-- B45 (design 06 §9.9, §10, §5.6; 02 §5.2, §6.1.8, §6.1.9; 08 §13): the console's reference data. An admin reads
-- and saves the faculty list, and reads and publishes the versioned legal texts. This builds the tool only: no
-- legal text is written or published here.
--   * admin_upsert_faculty(p_faculty, p_reason): p_faculty is a partial object; only the keys present change. `code`
--     names the row and never changes; an unknown code creates one (name and kind required). No stale-save check
--     (06 §10 gives none): the last save wins, and each save is audited. Nothing is deleted: a faculty is closed with
--     active = false, and members who chose it keep it.
--   * admin_publish_legal_document(p_kind, p_version, p_title, p_body_md, p_reason): publishes at once; a published
--     text is never edited, a change is a new version. p_title is added to 06 §10's arguments (the column is not null).
--     A charter or privacy notice is always published with requires_reacceptance, which clears every member's
--     onboarded_at (02 §5.2), the admin's own too. The other kinds are re-asked by their consent's version, or not at all.
--     While the other of the two has no published text nothing is cleared: nobody could accept, so nobody could get
--     back in. The very first pair therefore arrives by migration or seed, since no admin is onboarded before it.
--     A version is <prefix>@v<1 to 6 digits>, the prefix fixed by the kind (charter, privacy, live_location,
--     wallet_terms, licences). Publishes run one at a time; one that began before the newest text of its kind was
--     published is refused, so it cannot clear everyone for a text that never becomes current.
--   * The audit diff writes a version's "@" as a space: an audit diff may hold nothing that reads as an address.
-- The audit catalogue gains the two actions, appended to whatever it holds when this runs, so none is lost.

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue() || jsonb_build_object(
      'faculty.upsert', '{"fields": ["name", "kind", "campus_id", "active", "sort"], "reason": true}'::jsonb,
      'legal_document.publish', '{"fields": ["kind", "version", "requires_reacceptance"], "reason": true}'::jsonb))::text));
end;
$migration$;

-- 03 §4.1 as built by B24, with one change: the current texts are read against the clock, not the call's start, so an
-- acceptance that waited behind a publish does not stamp the member as having accepted the older text.
create or replace function private.complete_onboarding(p_uid uuid) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_done boolean;
begin
  select pp.onboarded_at is not null into v_done
  from public.profile_private as pp where pp.user_id = p_uid for update;
  if v_done is null or v_done then
    return coalesce(v_done, false);
  end if;
  if not exists (
    select 1 from public.attestations as a
    where a.user_id = p_uid and a.kind = 'age_18_plus' and a.withdrawn_at is null
  ) then
    return false;
  end if;
  if exists (
    select 1 from (values ('charter'::public.legal_document_kind), ('privacy_notice')) as k (kind)
    where (
      select c.action = 'grant' and c.text_version = (
        select d.version from public.legal_documents as d
        where d.kind = k.kind and d.published_at is not null and d.published_at <= pg_catalog.clock_timestamp()
        order by d.published_at desc, d.created_at desc
        limit 1)
      from public.consents as c
      where c.user_id = p_uid and c.purpose::text = k.kind::text
      order by c.created_at desc, c.id desc
      limit 1
    ) is not true
  ) then
    return false;
  end if;
  update public.profile_private as pp set onboarded_at = now() where pp.user_id = p_uid;
  return true;
end;
$$;
revoke all on function private.complete_onboarding(uuid) from public, anon, authenticated, service_role;

create function public.admin_list_faculties() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_staff('admin'); -- 06 §5.2: a live staff role and MFA
  return coalesce((
    select jsonb_agg(to_jsonb(f) order by f.sort, f.name, f.code) from public.faculties as f
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_faculties() from public, anon, service_role;
grant execute on function public.admin_list_faculties() to authenticated;
comment on function public.admin_list_faculties() is
  'B45, 06 §10: every faculty, closed ones too, for the console; admin with MFA; not audited.';

create function public.admin_upsert_faculty(p_faculty jsonb, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_reason constant text := private.require_reason(p_reason);
  v_key text;
  v_old public.faculties;
  v_row public.faculties;
  v_create boolean;
  v_diff jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(p_faculty) is distinct from 'object' then
    perform private.invalid_input('faculty', 'object');
  end if;
  for v_key in select jsonb_object_keys(p_faculty) loop
    if v_key not in ('code', 'name', 'kind', 'campus_id', 'active', 'sort') then
      perform private.invalid_input('faculty', 'unknown_key');
    end if;
  end loop;
  if jsonb_typeof(p_faculty -> 'code') is distinct from 'string' or (p_faculty ->> 'code') !~ '^[A-Z0-9_]{2,16}$' then
    perform private.invalid_input('code', 'format');
  end if;

  -- Two admins creating one code at once: the second waits, then updates the row the first wrote.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('faculty:' || (p_faculty ->> 'code'), 0));
  select * into v_old from public.faculties as f where f.code = p_faculty ->> 'code' for update;
  v_create := not found;
  if v_create then
    if not (p_faculty ?& array['name', 'kind']) then
      perform private.invalid_input('faculty', 'required_fields');
    end if;
    v_row.code := p_faculty ->> 'code';
    v_row.active := true;
    v_row.sort := 0;
  else
    v_row := v_old;
  end if;

  if p_faculty ? 'name' then
    if jsonb_typeof(p_faculty -> 'name') is distinct from 'string' or p_faculty ->> 'name' <> btrim(p_faculty ->> 'name')
       or not private.is_clean_text(p_faculty ->> 'name', 120) or strpos(p_faculty ->> 'name', E'\n') > 0 then
      perform private.invalid_input('name', 'text_1_to_120');
    end if;
    v_row.name := p_faculty ->> 'name';
  end if;
  if p_faculty ? 'kind' then
    if jsonb_typeof(p_faculty -> 'kind') is distinct from 'string'
       or not (p_faculty ->> 'kind') = any (pg_catalog.enum_range(null::public.faculty_kind)::text[]) then
      perform private.invalid_input('kind', 'one_of');
    end if;
    v_row.kind := (p_faculty ->> 'kind')::public.faculty_kind;
  end if;
  if p_faculty ? 'campus_id' then
    if p_faculty -> 'campus_id' = 'null'::jsonb then
      v_row.campus_id := null;
    else
      if not exists (select 1 from public.campuses as c where c.id::text = p_faculty ->> 'campus_id') then
        perform private.invalid_input('campus_id', 'unknown');
      end if;
      v_row.campus_id := (p_faculty ->> 'campus_id')::uuid;
    end if;
  end if;
  if p_faculty ? 'active' then
    if jsonb_typeof(p_faculty -> 'active') is distinct from 'boolean' then
      perform private.invalid_input('active', 'boolean');
    end if;
    v_row.active := (p_faculty -> 'active')::boolean;
  end if;
  if p_faculty ? 'sort' then
    if jsonb_typeof(p_faculty -> 'sort') is distinct from 'number' or (p_faculty ->> 'sort') !~ '^[0-9]{1,4}$' then
      perform private.invalid_input('sort', 'integer_0_to_9999');
    end if;
    v_row.sort := (p_faculty ->> 'sort')::smallint;
  end if;

  select coalesce(jsonb_object_agg(n.key, jsonb_build_array(
      private.campus_diff_value(to_jsonb(v_old) -> n.key), private.campus_diff_value(n.value))), '{}'::jsonb)
  into v_diff
  from jsonb_each(to_jsonb(v_row) - 'code') as n
  where v_create or to_jsonb(v_old) -> n.key is distinct from n.value;
  if v_diff = '{}'::jsonb then
    perform private.invalid_input('faculty', 'no_change');
  end if;

  if v_create then
    insert into public.faculties select (v_row).*;
  else
    update public.faculties as f set name = v_row.name, kind = v_row.kind, campus_id = v_row.campus_id,
      active = v_row.active, sort = v_row.sort
    where f.code = v_row.code;
  end if;
  perform private.audit(v_actor, 'faculty.upsert', 'faculty', v_row.code, v_diff, v_reason);
  return to_jsonb(v_row);
end;
$$;
revoke all on function public.admin_upsert_faculty(jsonb, text) from public, anon, service_role;
grant execute on function public.admin_upsert_faculty(jsonb, text) to authenticated;
comment on function public.admin_upsert_faculty(jsonb, text) is
  'B45, 06 §10: creates or changes one faculty from the keys given; admin with MFA, a reason, audited.';

-- A published text's row for the console: no body (get_legal_document serves the current one).
create function private.legal_document_json(d public.legal_documents) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('kind', d.kind, 'version', d.version, 'title', d.title,
    'requires_reacceptance', d.requires_reacceptance, 'published_at', d.published_at)
$$;
revoke all on function private.legal_document_json(public.legal_documents)
  from public, anon, authenticated, service_role;

create function public.admin_list_legal_documents() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_staff('admin');
  return coalesce((
    select jsonb_agg(private.legal_document_json(d) order by d.published_at desc nulls last, d.created_at desc, d.kind, d.version desc)
    from public.legal_documents as d
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_legal_documents() from public, anon, service_role;
grant execute on function public.admin_list_legal_documents() to authenticated;
comment on function public.admin_list_legal_documents() is
  'B45, 06 §10: every legal text version without its body, newest first, drafts last; admin with MFA; not audited.';

-- What the audit row of a publish records: never the text, and the version's "@" as a space.
create function private.legal_publish_diff(p_row public.legal_documents) returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object('kind', p_row.kind, 'version', replace(p_row.version, '@', ' '),
    'requires_reacceptance', p_row.requires_reacceptance)
$$;
revoke all on function private.legal_publish_diff(public.legal_documents) from public, anon, authenticated, service_role;

-- The publish itself, for the admin call below and for a forward migration that brings in an approved text (p_actor
-- null): a new installation's first charter and privacy notice can only arrive that way, since no admin is onboarded
-- before both exist. A migration calls it once per text, the charter first.
create function private.publish_legal_document(p_actor uuid, p_kind text, p_version text, p_title text,
  p_body_md text, p_reason text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_reason constant text := private.require_reason(p_reason);
  -- Pasted Markdown: Windows line ends become line feeds and a tab four spaces.
  v_body constant text := replace(replace(p_body_md, E'\r\n', E'\n'), E'\t', '    ');
  v_prefix text;
  v_row public.legal_documents;
begin
  if p_kind is null
     or not p_kind = any (pg_catalog.enum_range(null::public.legal_document_kind)::text[]) then
    perform private.invalid_input('kind', 'one_of');
  end if;
  v_prefix := case p_kind when 'privacy_notice' then 'privacy' when 'live_location_notice' then 'live_location'
    else p_kind end;
  -- Six digits at most: a longer run reads as a phone number, which the audit diff refuses.
  if p_version is null or p_version !~ ('^' || v_prefix || '@v[0-9]{1,6}$') then
    perform private.invalid_input('version', 'format');
  end if;
  if p_title is null or p_title <> btrim(p_title) or not private.is_clean_text(p_title, 120)
     or strpos(p_title, E'\n') > 0 then
    perform private.invalid_input('title', 'text_1_to_120');
  end if;
  if v_body is null or v_body !~ '[^[:space:]]' or not private.is_clean_text(v_body, 100000) then
    perform private.invalid_input('body_md', 'text_1_to_100000');
  end if;

  -- Only an approved, complete text is published. Refused: "draft" in the title; in the body, DRAFT or TODO in
  -- capitals, a draft mark or status line, "draft, not approved", and a [blank] that is not a link. A sentence saying USJ
  -- has not approved the text is not a draft mark: the approved demo texts carry it.
  if p_title ~* '\ydraft\y' then
    perform private.invalid_input('title', 'draft');
  end if;
  if v_body ~ '\y(DRAFT|TODO)\y'
     or v_body ~* '(^|\n)[>#*_\[ ]*draft([]:,.*]|[[:blank:]]*(\n|$))'
     or v_body ~* '\ystatus[^[:alnum:]\n]+draft\y'
     or v_body ~* '\ydraft, +not +approved\y'
     or v_body ~ '\[[^]\n]*\]([^(]|$)' then
    perform private.invalid_input('body_md', 'draft');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('legal_publish', 0));
  -- A text published after this call began (a scheduled one is later than the clock and does not count). The
  -- charter and the privacy notice count for each other: each decides whether the other clears anyone.
  if exists (select 1 from public.legal_documents as d
             where (d.kind = p_kind::public.legal_document_kind
                    or (p_kind in ('charter', 'privacy_notice') and d.kind in ('charter', 'privacy_notice')))
               and d.published_at > pg_catalog.now()
               and d.published_at <= pg_catalog.clock_timestamp()) then
    perform private.invalid_input('version', 'newer_published');
  end if;

  insert into public.legal_documents (kind, version, title, body_md, requires_reacceptance, published_at, created_by)
  values (p_kind::public.legal_document_kind, p_version, p_title, v_body,
    p_kind in ('charter', 'privacy_notice'), pg_catalog.now(), p_actor)
  on conflict (kind, version) do nothing
  returning * into v_row;
  if not found then
    perform private.invalid_input('version', 'duplicate');
  end if;

  -- Every row (`where true`, which safeupdate asks for): an acceptance that has stamped a row but not committed is
  -- then waited for and cleared, where a filter on the old, still empty stamp would pass it by.
  if v_row.requires_reacceptance and private.legal_version('charter') is not null
     and private.legal_version('privacy_notice') is not null then
    update public.profile_private as pp set onboarded_at = null where true;
  end if;
  -- A migration's publish is audited here; an admin's in the RPC, which writes its own audit row (81-audit-catalogue).
  if p_actor is null then
    perform private.audit(null, 'legal_document.publish', 'legal_document', v_row.id::text,
      private.legal_publish_diff(v_row), v_reason);
  end if;
  return private.legal_document_json(v_row);
end;
$$;
revoke all on function private.publish_legal_document(uuid, text, text, text, text, text)
  from public, anon, authenticated, service_role;

create function public.admin_publish_legal_document(p_kind text, p_version text, p_title text, p_body_md text,
  p_reason text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_document jsonb;
  v_row public.legal_documents;
begin
  v_document := private.publish_legal_document(v_actor, p_kind, p_version, p_title, p_body_md, p_reason);
  select d.* into v_row from public.legal_documents as d
  where d.kind = p_kind::public.legal_document_kind and d.version = p_version;
  perform private.audit(v_actor, 'legal_document.publish', 'legal_document', v_row.id::text,
    private.legal_publish_diff(v_row), private.require_reason(p_reason));
  return v_document;
end;
$$;
revoke all on function public.admin_publish_legal_document(text, text, text, text, text)
  from public, anon, service_role;
grant execute on function public.admin_publish_legal_document(text, text, text, text, text) to authenticated;
comment on function public.admin_publish_legal_document(text, text, text, text, text) is
  'B45, 06 §10: publishes one new version of a legal text; a charter or privacy notice makes every member accept again; admin with MFA, a reason, audited.';

-- Who saved a text is the console's to read, not a member's (the student, Thu 24 Dec 2026): the table-wide grant of
-- B11a becomes a grant of every column but created_by.
revoke select on public.legal_documents from authenticated;
grant select (id, kind, version, title, body_md, requires_reacceptance, published_at, created_at)
  on public.legal_documents to authenticated;
