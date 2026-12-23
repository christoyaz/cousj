-- B35 part 2c, the community-rules filter (design 08 §9.4; 03 §4.8; BUILD-STEPS B35): send_message refuses a text
-- line that holds a term of the staff-only setting moderation.denylist, with invalid_input (rule community_rules),
-- and stores nothing. Terms match whole words, whatever the case, the accents' letters, the punctuation and the
-- spacing; a quick reply is a fixed code and is not checked. The list ships empty: moderators fill it in.
-- Fictitious, made-up terms only ("zzslur" and the like); everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(33);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Calls send_message as a persona, then runs a probe as the owner: {ok, probe}, or {state, message, detail}.
-- The call is rolled back unless p_keep.
create function pg_temp.send(p_code text, p_conv text, p_body text, p_qr text default null, p_cmid uuid default null,
  p_probe text default 'select null::jsonb', p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    v := public.send_message(p_conv::uuid, p_body, p_qr, p_cmid);
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    execute p_probe into v_probe;
    -- B39 (c): a refusal by the filter is returned (so its hit commits), in PostgREST's error shape; read it as
    -- the error it stands for. 80-filter-hits pins the shape and the status.
    v := case when v ? 'code'
      then jsonb_build_object('state', v ->> 'code', 'message', v ->> 'message', 'detail', (v ->> 'details')::jsonb)
      else jsonb_build_object('ok', v, 'probe', v_probe) end;
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- The error of a call: its message and, when there is one, its rule or reason ('ok' on success).
create function pg_temp.err(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok'
    else concat_ws(' ', p ->> 'message', coalesce(p #>> '{detail,rule}', p #>> '{detail,reason}')) end
$$;

create function pg_temp.say(p_body text) returns text
language sql as $$ select pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', p_body)) $$;

-- 1. The setting (08 §9.4: a small admin-editable list): staff only, editable, an array of strings, empty by default.
select is((select row(s.value, s.value_schema, s.visibility, s.editable, s.setting_group, s.phase)::text
  from public.app_settings as s where s.key = 'moderation.denylist'),
  row('[]'::jsonb, '{"type": "array", "items": {"type": "string"}}'::jsonb, 'staff'::public.setting_visibility, true,
    'moderation'::text, 'Core'::text)::text,
  'moderation.denylist: [], an array of strings, staff only, editable, Core');
select is(pg_temp.say('Anything at all, zzslur included.'), 'ok', 'an empty list refuses nothing');
select ok(not has_function_privilege('authenticated', 'private.community_rules_hit(text)', 'execute'),
  'the matcher is owner only');

-- 2. With a list (fictitious terms): a single word, a two-word phrase, an Arabizi-style term with a digit, an accented one.
update public.app_settings set value = '["zzslur", "zz threat you", "m3zzz", "crétinzz", "  "]'::jsonb
where key = 'moderation.denylist';
select is(pg_temp.say('You are a zzslur.'), 'invalid_input community_rules', 'a listed word: refused, rule community_rules');
select is((select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'zzslur') #>> '{detail,field}'), 'body', 'on the field body');
select is((select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'zzslur') ->> 'state'), 'PT400', 'with PT400');
select is(pg_temp.say('ZZSLUR!!'), 'invalid_input community_rules', 'whatever the case and the punctuation');
select is(pg_temp.say('I will ZZ   threat, you.'), 'invalid_input community_rules', 'a phrase across spaces and punctuation');
select is(pg_temp.say('yalla M3ZZZ'), 'invalid_input community_rules', 'a term with a digit (Arabizi)');
select is(pg_temp.say('quel CRÉTINZZ'), 'invalid_input community_rules', 'an accented term, whatever the case');
select is(pg_temp.say('zzslurry and pre-zzslurs are fine'), 'ok', 'only whole words match');
select is(pg_temp.say('See you at 07:41.'), 'ok', 'an ordinary line is sent; a blank term matches nothing');
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', null, 'running_5_late')), 'ok', 'a quick reply is not checked');
select is((select pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'zzslur', null, null,
    'select to_jsonb(count(*)) from public.messages') ? 'ok'), false, 'a refused line is not stored (the call fails)');
select is((select count(*)::int from public.messages where body ilike '%zzslur%'), 0, 'and nothing holds it');

-- 3. Review round 1 (Sonnet). F1: an invisible character inside a word (zero-width space or joiner, soft hyphen,
-- word joiner, BOM) does not hide it. F2: accents fold both ways (a listed "crétinzz" refuses "cretinzz"; a listed
-- plain term refuses its accented spelling). F5: the list is not readable by a member nor by get_public_config(); a
-- non-member learns not_found and a read-only thread read_only before any filter; the database lowercases accents.
select is(pg_temp.say(E'zz\u200Bslur'), 'invalid_input community_rules', 'a zero-width space inside the word (F1)');
select is(pg_temp.say(E'z\u00ADzs\u200Dlur\u2060'), 'invalid_input community_rules', 'a soft hyphen, a joiner and a word joiner (F1)');
select is(pg_temp.say(E'\uFEFFm3zzz'), 'invalid_input community_rules', 'a byte-order mark (F1)');
select is(pg_temp.say('quel cretinzz'), 'invalid_input community_rules', 'a listed accented term refuses its plain spelling (F2)');
update public.app_settings set value = '["zzslur", "eleve zz"]'::jsonb where key = 'moderation.denylist';
select is(pg_temp.say('ÉLÈVE zz!'), 'invalid_input community_rules', 'a listed plain term refuses its accented spelling (F2)');
select is(lower('É'), 'é', 'the database lowercases accented letters (the matcher''s locale)');

-- 4. Review round 2 (Opus). F6: look-alike letter forms fold to the plain letter (NFKD, then lowercase: full-width
-- and mathematical letters), and invisible or combining characters outside round 1's ranges do not split a word
-- (variation selectors, combining marks of other blocks, tag characters, Hangul fillers, the Arabic letter mark,
-- Arabic vowel marks and the tatweel). A whole word still has to match.
update public.app_settings set value = '["zzslur", "ززسلر"]'::jsonb where key = 'moderation.denylist';
select is(pg_temp.say('ＺＺＳＬＵＲ'), 'invalid_input community_rules', 'full-width capitals (F6)');
select is(pg_temp.say(E'\U0001D419\U0001D419\U0001D412\U0001D40B\U0001D414\U0001D411'), 'invalid_input community_rules', 'mathematical bold capitals (F6)');
select is(pg_temp.say(E'zz️sl\U000E0041ur'), 'invalid_input community_rules', 'a variation selector and a tag character (F6)');
select is(pg_temp.say(E'zz⃝sl᷀ur'), 'invalid_input community_rules', 'combining marks outside U+0300-036F (F6)');
select is(pg_temp.say(E'zzㅤslﾠur'), 'invalid_input community_rules', 'Hangul fillers (F6)');
select is(pg_temp.say(E'انت ززِسـلر'), 'invalid_input community_rules', 'an Arabic vowel mark and a tatweel (F6)');
select is(pg_temp.say(E'زز؜سلر'), 'invalid_input community_rules', 'the Arabic letter mark (F6)');
select is(pg_temp.say('ＺＺＳＬＵＲＲＹ is fine'), 'ok', 'a longer full-width word is still not a whole-word match (F6)');
create function pg_temp.member_rows() returns integer
language plpgsql as $$
declare
  v integer;
begin
  perform tests.authenticate_as('U-ACC');
  select count(*) into v from public.app_settings where key = 'moderation.denylist';
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
select is(pg_temp.member_rows(), 0, 'a member reads no moderation.denylist row (F5)');
select ok(not (public.get_public_config() ? 'moderation.denylist'), 'get_public_config() does not hold it (F5)');
select is(pg_temp.err(pg_temp.send('U-UNR', 'a3500000-0000-4000-8000-000000000001', 'zzslur')), 'not_found', 'a non-member: not_found, not the filter (F5)');
update public.conversations set read_only_at = now() - interval '1 second' where id = 'a3500000-0000-4000-8000-000000000001';
select is(pg_temp.err(pg_temp.send('U-ACC', 'a3500000-0000-4000-8000-000000000001', 'zzslur')), 'invalid_state read_only', 'a read-only thread: read_only first (F5)');

select * from finish();
rollback;
