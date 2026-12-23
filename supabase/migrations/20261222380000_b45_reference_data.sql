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
-- The audit catalogue is replaced whole, as every step does: main's newest list plus the two actions.

create or replace function private.audit_catalogue() returns jsonb
language sql immutable set search_path = ''
as $$
  select '{
    "role.grant": {"fields": ["role"], "reason": true},
    "role.revoke": {"fields": ["role"], "reason": true},
    "role.bootstrap": {"fields": ["role"], "reason": true},
    "consent.grant": {"fields": ["purpose"], "reason": false},
    "consent.withdraw": {"fields": ["purpose"], "reason": false},
    "trip.publish": {"fields": ["campus_id", "direction"], "reason": false},
    "trip.edit": {"fields": ["edit_seq", "changed"], "reason": false},
    "booking.create": {"fields": ["trip_id"], "reason": false},
    "report.create": {"fields": ["target_kind"], "reason": false},
    "block.system_cancel": {"fields": ["trip_id", "booking_id"], "reason": false},
    "console.access_denied": {"fields": ["cause"], "reason": false},
    "console.session_start": {"fields": [], "reason": false},
    "user.search": {"fields": ["mode", "query_length", "result_ids"], "reason": false},
    "user.view": {"fields": [], "reason": false},
    "dispute.view": {"fields": ["subject"], "reason": false},
    "dispute.resolve": {"fields": ["subject", "decision", "booking_status"], "reason": true},
    "report.view": {"fields": [], "reason": false},
    "report.assign": {"fields": ["status", "assigned_to"], "reason": false},
    "report.dismiss": {"fields": ["status"], "reason": true},
    "report.escalate": {"fields": ["status"], "reason": true},
    "report.reopen": {"fields": ["status"], "reason": true},
    "moderation.warn": {"fields": ["suggested", "reports"], "reason": true},
    "moderation.suspend": {"fields": ["suggested", "ends_at", "trips_cancelled", "bookings_cancelled", "reports"],
      "reason": true},
    "moderation.ban": {"fields": ["suggested", "trips_cancelled", "bookings_cancelled", "reports"], "reason": true},
    "moderation.lift": {"fields": ["lifts_action_id"], "reason": true},
    "settings.update": {"fields": ["key", "old", "new", "version"], "reason": true},
    "export.requested": {"fields": [], "reason": false},
    "campus.create": {"fields": ["code", "name", "short_name", "aliases", "address", "active", "sort",
      "reference_point_moved_m", "outline"], "reason": true},
    "campus.update": {"fields": ["code", "name", "short_name", "aliases", "address", "active", "sort",
      "reference_point_moved_m", "outline"], "reason": true},
    "place.create": {"fields": ["name", "kind", "locality", "district", "campus"], "reason": true},
    "place.update": {"fields": ["name", "locality", "district", "moved_m"], "reason": true},
    "place.activate": {"fields": ["active"], "reason": true},
    "place.deactivate": {"fields": ["active"], "reason": true},
    "faculty.upsert": {"fields": ["name", "kind", "campus_id", "active", "sort"], "reason": true},
    "legal_document.publish": {"fields": ["kind", "version", "requires_reacceptance"], "reason": true}
  }'::jsonb
$$;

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

  -- Only an approved text is published: the word "draft" in the title, or DRAFT in capitals in the body, refuses it.
  if p_title ~* '\ydraft\y' then
    perform private.invalid_input('title', 'draft');
  end if;
  if v_body ~ '\yDRAFT\y' then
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
  perform private.audit(p_actor, 'legal_document.publish', 'legal_document', v_row.id::text,
    jsonb_build_object('kind', v_row.kind, 'version', replace(v_row.version, '@', ' '),
      'requires_reacceptance', v_row.requires_reacceptance), v_reason);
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
begin
  return private.publish_legal_document(v_actor, p_kind, p_version, p_title, p_body_md, p_reason);
end;
$$;
revoke all on function public.admin_publish_legal_document(text, text, text, text, text)
  from public, anon, service_role;
grant execute on function public.admin_publish_legal_document(text, text, text, text, text) to authenticated;
comment on function public.admin_publish_legal_document(text, text, text, text, text) is
  'B45, 06 §10: publishes one new version of a legal text; a charter or privacy notice makes every member accept again; admin with MFA, a reason, audited.';
