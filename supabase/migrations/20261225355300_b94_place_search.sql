-- B94 (review-log X7-5; 05 M17; 08 §23 X7): public.search_places(p_query), the named places a member can jump the map
-- to: the landmarks, meeting points and highway exits of public.places, and the town and village names. No geocoder is
-- called, so nothing a member types leaves our servers. Behind features.place_search.
--
-- The town names have their own table, read by this search only: public.places, its kinds and every function that
-- reads it (area labels, quotes, the pin screen's list, the console's places) stay as they are.

create table private.place_names (
  id uuid primary key default gen_random_uuid(),
  name text not null constraint place_names_name_chk check (private.is_clean_text(name, 120)),
  location extensions.geography(point, 4326) not null,
  locality text not null constraint place_names_locality_chk check (private.is_clean_text(locality, 120)),
  district text not null constraint place_names_district_chk check (
    district in ('Beirut', 'Metn', 'Kesrouan', 'Baabda', 'Koura', 'Tripoli', 'Saida', 'Zahle', 'Other'))
);
alter table private.place_names enable row level security;
revoke all on private.place_names from public, anon, authenticated, service_role;

-- One spelling for a name and for what a member types: accents and case folded (search_key), and hyphens,
-- apostrophes and runs of spaces read as one space ("Ain el Remmaneh" finds "Aïn el-Remmaneh").
create function private.place_key(a text, b text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select btrim(regexp_replace(private.search_key(a, b), '[-''’ ]+', ' ', 'g'))
$$;
revoke all on function private.place_key(text, text) from public, anon, authenticated, service_role;

-- What the search reads: the named places (never a campus gate or a closed one) and the town names, inside Lebanon.
create function private.searchable_places()
returns table (id uuid, name text, kind text, location extensions.geography, locality text, district text)
language sql stable set search_path = ''
as $$
  select s.id, s.name, s.kind, s.location, s.locality, s.district
  from (
    select p.id, p.name, p.kind::text as kind, p.location, p.locality, p.district
    from public.places as p where p.active and p.kind <> 'campus_gate'
    union all
    select n.id, n.name, 'locality', n.location, n.locality, n.district from private.place_names as n
  ) as s
  where extensions.st_x(s.location::extensions.geometry) between 35.10 and 36.63
    and extensions.st_y(s.location::extensions.geometry) between 33.05 and 34.70
$$;
revoke all on function private.searchable_places() from public, anon, authenticated, service_role;

create function public.search_places(p_query text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_key text;
  v_like text;
  v_ids uuid[];
  -- First words that many places share. A close spelling is judged on what follows them.
  v_common constant text := '^((beit|deir|dayr|ain|kfar|el|al|ed|er|es|ech) )+';
  v_core text;
  v_joined text;
begin
  perform private.assert_active_member(v_uid);
  if not private.feature('place_search') then
    perform private.invalid_input('place_search', 'not_available');
  end if;
  if p_query is null or char_length(btrim(p_query)) not between 2 and 60 or not private.is_clean_text(p_query, 60) then
    perform private.invalid_input('query', '2_to_60_characters');
  end if;
  perform private.rl_hit('search_places', v_uid::text, 60, interval '1 minute');
  v_key := private.place_key(p_query, '');
  -- Checked again once folded: two accents on their own fold to nothing, which would match every place.
  if char_length(v_key) < 2 then
    perform private.invalid_input('query', '2_to_60_characters');
  end if;
  -- A % or _ typed by the member is a letter to find, not a wildcard.
  v_like := '%' || replace(replace(replace(v_key, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  -- Names that hold the words: those that start with them first, then the shorter.
  v_ids := array(
    select p.id from private.searchable_places() as p
    where private.place_key(p.name, p.locality) like v_like
    order by private.place_key(p.name, '') like substr(v_like, 2) desc, char_length(p.name), p.name, p.id
    limit 8);
  -- Only when no name or area does: a common other spelling of a name ("Jouniyeh", "Ashrafieh"). Names are compared
  -- whole and without their shared first words, so "Deir el Harf" does not offer "Deir el Qamar"; and with every
  -- space taken out, at a stricter score, for a name typed in one word ("beitmery", "deirelqamar").
  if cardinality(v_ids) = 0 and char_length(v_key) >= 5 then
    v_core := regexp_replace(v_key, v_common, '');
    v_joined := replace(v_key, ' ', '');
    v_ids := array(
      select p.id from private.searchable_places() as p,
        lateral (select
          extensions.similarity(v_core, regexp_replace(private.place_key(p.name, ''), v_common, '')) as core,
          extensions.similarity(v_joined, replace(private.place_key(p.name, ''), ' ', '')) as joined) as s
      where (s.core >= 0.4 or s.joined >= 0.5)
      order by greatest(s.core, s.joined) desc,
        extensions.similarity(v_key, private.place_key(p.name, '')) desc, char_length(p.name), p.name, p.id
      limit 8);
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'kind', p.kind, 'locality', p.locality,
        'district', p.district,
        'point', jsonb_build_object('lat', extensions.st_y(p.location::extensions.geometry),
          'lng', extensions.st_x(p.location::extensions.geometry))) order by f.place)
    from unnest(v_ids) with ordinality as f (id, place)
    join private.searchable_places() as p on p.id = f.id), '[]'::jsonb);
end;
$$;
revoke all on function public.search_places(text) from public, anon, service_role;
grant execute on function public.search_places(text) to authenticated;
comment on function public.search_places(text) is
  'B94, 05 M17: at most 8 named places matching 2 to 60 characters (accents and case folded), never a campus gate; behind features.place_search; 60 a minute.';
