-- B47 (design 08 §14.2): the daily limits that were missing or written into a function, and V-10's search volume flag.
-- Four new settings (messages, contests, live starts, the search flag threshold), read by send_message, open_contest,
-- start_live_session and admin_list_search_flags; each function is main's text with that one limit. The trip edit
-- limit becomes the design's 10 per trip per day (it was 20 per driver, chosen at B36 without 08's row; coordinator's
-- decision, Wed 23 Dec 2026): update_trip counts per trip, and the seeded 20 becomes 10 (a value an admin changed
-- stays). Expand only: no table, column or signature changes.
-- replaces: public.send_message 20261216020000
-- replaces: public.open_contest 20261222090000
-- replaces: public.start_live_session 20261219090000
-- replaces: public.update_trip 20261218090000

insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
select r.key, r.value::jsonb, '{"type":"integer","minimum":1,"maximum":1000000}'::jsonb, 'staff', true, 'limits',
  'Core', 'settings.' || r.key || '.help'
from (values
  ('limits.messages_per_day', '300'),
  ('limits.contests_per_week', '5'),
  ('limits.live_starts_per_trip', '5'),
  ('limits.search_flag_per_day', '150')
) as r (key, value);

update public.app_settings set value = '10'::jsonb where key = 'limits.trip_edits_per_day' and value = '20'::jsonb;

create or replace function public.send_message(
  p_conversation_id uuid,
  p_body text default null,
  p_quick_reply text default null,
  p_client_msg_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_body text;
  v_max integer;
  v_conv public.conversations;
  v_side text;
  v_other uuid;
  v_msg public.messages;
begin
  -- Auth (03 §4.8): an active member; a suspended one reads only (account_inactive).
  perform private.assert_active_member(v_uid);

  -- The inputs, before any lock (08 §15.2): exactly one of a body and a quick reply. The body is cleaned (multi-line,
  -- no control or bidirectional characters, trimmed) and holds 1 to chat.max_chars code points; the column's CHECK
  -- holds 1,000 whatever the setting says. Nothing of the input goes into an error.
  if (p_body is null) = (p_quick_reply is null) then
    perform private.invalid_input('body', 'one_of');
  end if;
  if p_quick_reply is not null then
    if p_quick_reply not in ('at_pickup', 'running_5_late', 'running_10_late', 'cant_find_you', 'on_my_way', 'boarded') then
      perform private.invalid_input('quick_reply', 'one_of');
    end if;
    v_body := p_quick_reply; -- a quick reply's body is its code (part 1a, D14), so the row stays clean text
  else
    v_body := private.clean_text(p_body, true);
    if v_body is null then
      perform private.invalid_input('body', 'required');
    end if;
    v_max := least((private.setting('chat.max_chars') #>> '{}')::integer, 1000);
    if char_length(v_body) > v_max then
      perform private.invalid_input('body', 'max_length');
    end if;
  end if;

  -- 1. Lock the thread (03 §1.8 as built: conversations after bookings; nothing else is locked). A thread that is not
  -- the caller's, or that a block hides, is not found: the block must not be observable (decisions log, conflict 2).
  select * into v_conv from public.conversations as c where c.id = p_conversation_id for update;
  if not found or not private.conversation_member(v_uid, v_conv.id) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'conversation_id')::text, hint = 'errors.not_found';
  end if;
  v_side := case when v_conv.driver_id = v_uid then 'driver' else 'passenger' end;
  v_other := case when v_side = 'driver' then v_conv.passenger_id else v_conv.driver_id end;

  -- 2. Idempotent (02 §6.5.2): a repeat of the same client_msg_id returns the first message, even once read-only.
  if p_client_msg_id is not null then
    select * into v_msg from public.messages as m
    where m.conversation_id = v_conv.id and m.sender_id = v_uid and m.client_msg_id = p_client_msg_id;
    if found then
      return jsonb_build_object('message_id', v_msg.id, 'created_at', v_msg.created_at);
    end if;
  end if;

  -- 3. Writable (03 §3.15): before read_only_at, and not closed by a block (even a lifted one: nothing is restored)
  -- or by moderation. The reason is not named (08 AZ-9): read_only alone.
  if now() >= v_conv.read_only_at or v_conv.closed_reason in ('blocked', 'moderation') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'read_only')::text, hint = 'errors.invalid_state';
  end if;

  -- 4. The quick reply belongs to the sender's side (03 §3.15, amended Sat 28 Nov 2026).
  if p_quick_reply is not null and p_quick_reply <> all (case v_side
      when 'driver' then array['at_pickup', 'running_5_late', 'running_10_late', 'on_my_way', 'cant_find_you']
      else array['at_pickup', 'running_5_late', 'running_10_late', 'cant_find_you', 'boarded', 'on_my_way'] end) then
    perform private.invalid_input('quick_reply', 'role');
  end if;

  -- 4b. The community-rules filter (08 §9.4; B35 part 2c): a text line holding a term of moderation.denylist is refused,
  -- visibly (03 §4.8 "never blocks silently"), and nothing is stored. A quick reply is a fixed code. The hit counter
  -- and the automatic report after three hits in 24 h come with the reports table (B39; decisions log).
  if p_quick_reply is null and private.community_rules_hit(v_body) then
    perform private.invalid_input('body', 'community_rules');
  end if;

  -- 5. The limits (03 §4.8; 08 §9.3, §14): chat.max_per_minute per conversation per sender, and
  -- limits.messages_per_day a Beirut day per sender.
  perform private.rl_hit('send_message', v_conv.id::text || ':' || v_uid::text,
    (private.setting('chat.max_per_minute') #>> '{}')::integer, interval '1 minute');
  perform private.rl_hit('send_message_day', v_uid::text,
    (private.setting('limits.messages_per_day') #>> '{}')::integer, interval '1 day');

  -- 6. The message; 1b's trigger broadcasts message.created {message_id} on conversation:<id>.
  begin
    insert into public.messages (conversation_id, sender_id, kind, body, quick_reply_code, client_msg_id)
    values (v_conv.id, v_uid, case when p_quick_reply is null then 'text' else 'quick_reply' end::public.message_kind,
      v_body, p_quick_reply, p_client_msg_id)
    returning * into v_msg;
  exception
    when check_violation then
      perform private.invalid_input('body', 'check');
  end;
  update public.conversations set last_message_at = v_msg.created_at where id = v_conv.id;

  -- 7. The other member is told (03 §4.8: message.new, push.message, one per conversation, recipient and 5 minutes);
  -- the ctx is the conversation id alone, never the body (08 §9.3). A deleted counterpart is told nothing.
  if v_other is not null then
    perform private.emit('message.new', v_other, jsonb_build_object('conversation_id', v_conv.id),
      'msg:' || v_conv.id::text || ':' || v_other::text || ':'
        || floor(extract(epoch from v_msg.created_at) / 300)::bigint::text);
  end if;
  return jsonb_build_object('message_id', v_msg.id, 'created_at', v_msg.created_at);
end;
$$;
revoke all on function public.send_message(uuid, text, text, uuid) from public, anon, service_role;
grant execute on function public.send_message(uuid, text, text, uuid) to authenticated;
comment on function public.send_message(uuid, text, text, uuid) is
  'B35, 03 §4.8: writes a text line or a quick reply in one of the caller''s threads; the other member is told.';

create or replace function public.open_contest(p_booking_id uuid, p_subject text, p_reason_code text, p_note text,
  p_client_request_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_prior jsonb;
  v public.bookings;
  v_driver uuid;
  v_side public.trip_role;
  v_mark public.reliability_events;
  v_dispute uuid;
begin
  perform private.assert_not_deleted(v_uid);
  if p_subject is null or p_subject not in ('passenger_no_show', 'driver_no_show', 'late_arrival', 'payment') then
    perform private.invalid_input('subject', 'allowed');
  end if;
  v_prior := private.idem_begin(v_uid, 'open_contest', p_client_request_id, jsonb_build_object('booking_id',
    p_booking_id, 'subject', p_subject, 'reason_code', p_reason_code, 'note', p_note));
  if v_prior is not null then
    return v_prior;
  end if;

  select * into v from public.bookings as b where b.id = p_booking_id;
  select t.driver_id into v_driver from public.trips as t where t.id = v.trip_id;
  if v.id is null or v_uid is null or v_uid is distinct from v.passenger_id and v_uid is distinct from v_driver then
    perform private.not_found('booking_id');
  end if;
  v_side := case when v_uid = v_driver then 'driver'::public.trip_role else 'passenger'::public.trip_role end;
  if (p_subject in ('passenger_no_show', 'payment')) <> (v_side = 'passenger') then
    raise exception using errcode = 'PT403', message = 'forbidden',
      detail = json_build_object('field', 'subject')::text, hint = 'errors.forbidden';
  end if;
  if p_subject = 'payment' then
    perform private.invalid_input('subject', 'not_available'); -- X6
  end if;
  if p_reason_code is null or p_reason_code <> all (case p_subject
      when 'late_arrival' then array['accident_or_emergency', 'road_closure', 'police_check', 'other']
      else array['i_was_there', 'other_side_absent', 'app_or_gps_error', 'other'] end) then
    perform private.invalid_input('reason_code', 'allowed');
  end if;
  if p_note is not null and not private.is_clean_text(p_note, 500) then
    perform private.invalid_input('note', 'clean_text_500');
  end if;
  if p_subject = 'late_arrival' then -- 03 §3.10: one trip-level contest on the trip's mark
    -- 08 §14.2: limits.contests_per_week. A refusal below rolls the hit back, so only an opened contest counts.
    perform private.rl_hit('open_contest', v_uid::text,
      (private.setting('limits.contests_per_week') #>> '{}')::integer, interval '7 days');
    return private.idem_finish(v_uid, p_client_request_id,
      private.open_late_contest(v_uid, v_now, v.trip_id, v.id, p_reason_code, p_note));
  end if;

  perform 1 from public.trips as t where t.id = v.trip_id for update;
  select * into v from public.bookings as b where b.id = p_booking_id for update;
  if v.status <> (case p_subject when 'passenger_no_show' then 'no_show'::public.booking_status
      else 'driver_no_show'::public.booking_status end) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status)::text, hint = 'errors.invalid_state';
  end if;
  select * into v_mark from public.reliability_events as r
  where r.booking_id = v.id and r.kind = 'no_show' and r.role = v_side and r.user_id = v_uid
  for update;
  if not found or v_mark.status = 'disputed' or exists (select 1 from public.disputes as d
      where d.booking_id = v.id and d.reliability_event_id = v_mark.id) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'mark', coalesce(v_mark.status::text, 'none'))::text,
      hint = 'errors.invalid_state';
  end if;
  if v_mark.status <> 'pending' or v_now >= v_mark.contest_until then
    raise exception using errcode = 'PT409', message = 'too_late',
      detail = json_build_object('closed_at', coalesce(v_mark.resolved_at, v_mark.contest_until))::text,
      hint = 'errors.too_late';
  end if;

  -- 08 §14.2: limits.contests_per_week, counted when a contest is opened (a replay returned above).
  perform private.rl_hit('open_contest', v_uid::text,
    (private.setting('limits.contests_per_week') #>> '{}')::integer, interval '7 days');
  insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, received_at)
  values (v.trip_id, v.id, 'contest_opened', case v_side when 'driver' then 'driver_tap' else 'passenger_tap' end,
    v_uid, v_now);
  v_dispute := private.open_dispute(v.id, p_subject::public.dispute_subject, v_uid, v_side::text::public.dispute_opener,
    case v_side when 'driver' then v.passenger_id else v_driver end, p_reason_code, p_note, v_mark.id,
    v_mark.contest_until);
  return private.idem_finish(v_uid, p_client_request_id,
    jsonb_build_object('dispute_id', v_dispute, 'booking_id', v.id, 'status', 'disputed'));
end;
$$;
revoke all on function public.open_contest(uuid, text, text, text, uuid) from public, anon, service_role;
grant execute on function public.open_contest(uuid, text, text, text, uuid) to authenticated;
comment on function public.open_contest(uuid, text, text, text, uuid) is
  'B38, B38c, 03 §4.7 (BK-12, §3.12): the marked side contests its mark inside the window, once per mark; the driver contests the trip''s late-arrival mark (one trip-level contest, reasons accident_or_emergency, road_closure, police_check, other).';

create or replace function public.start_live_session(p_trip_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := pg_catalog.now();
  v_trip public.trips;
  v_old public.live_sessions;
  v_expires timestamptz;
  v_id uuid;
  v_passenger uuid;
  v_max integer;
begin
  perform private.assert_active_member(v_uid);
  select * into v_trip from public.trips as t where t.id = p_trip_id and t.driver_id = v_uid for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  -- L3: lock the kill switch's row first (a switch-off UPDATE waits for this transaction, and live_ends_switch then ends
  -- the session inserted below); the flag is read after the lock, so a switch-off that committed meanwhile is seen.
  perform 1 from public.app_settings as s where s.key = 'features.live_location' for share;
  if not private.feature('live_location') then
    perform private.invalid_input('live_location', 'not_available');
  end if;
  -- Before the trip's state: a published trip not yet started asks again at Start trip (03 §3.16, T-START-2).
  if not private.has_consent(v_uid, 'live_location', private.consent_version('live_location')) then
    raise exception using errcode = 'PT409', message = 'live_consent_required',
      detail = json_build_object('purpose', 'live_location')::text, hint = 'errors.live_consent_required';
  end if;
  if v_trip.status <> 'in_progress' or v_trip.driver_started_at is null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', array['in_progress'],
        'rule', 'driver_not_started')::text, hint = 'errors.invalid_state';
  end if;

  select * into v_old from public.live_sessions as s where s.trip_id = v_trip.id and s.ended_at is null;
  if found and v_old.expires_at > v_now then
    return jsonb_build_object('session_id', v_old.id, 'topic', 'live:' || v_old.id::text,
      'expires_at', v_old.expires_at);
  end if;
  v_expires := least(coalesce(v_trip.latest_arrival_at, v_trip.planned_arrival_at) + interval '30 minutes',
    v_now + interval '2 hours');
  if v_expires <= v_now then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', array['in_progress'],
        'rule', 'sharing_window_over')::text, hint = 'errors.invalid_state';
  end if;
  -- 08 §14.2: limits.live_starts_per_trip (the trip row is locked above, so two starts cannot both be the last one).
  -- An open session was returned above and is not a new start. A session the server ended (a roster change, L-6, or
  -- the kill switch) does not count: the app must start again, and a passenger could use up the driver's starts.
  v_max := (private.setting('limits.live_starts_per_trip') #>> '{}')::integer;
  if (select count(*) from public.live_sessions as s where s.trip_id = v_trip.id
      and (s.end_reason is null or s.end_reason not in ('roster_changed', 'switched_off'))) >= v_max then
    raise exception using errcode = 'PT429', message = 'rate_limited',
      detail = json_build_object('limit', 'limits.live_starts_per_trip', 'max', v_max)::text,
      hint = 'errors.rate_limited';
  end if;
  if v_old.id is not null then
    update public.live_sessions as s set ended_at = v_now, end_reason = 'cap' where s.id = v_old.id;
  end if;
  insert into public.live_sessions (trip_id, driver_id, consent_version, started_at, expires_at)
  values (v_trip.id, v_uid, private.consent_version('live_location'), v_now, v_expires)
  returning id into v_id;
  for v_passenger in
    select b.passenger_id from public.bookings as b
    where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded') and b.passenger_id is not null
      and not private.is_blocked_between(v_uid, b.passenger_id)
    order by b.passenger_id
  loop
    perform private.emit('live.started', v_passenger,
      jsonb_build_object('trip_id', v_trip.id, 'campus_id', v_trip.campus_id, 'direction', v_trip.direction),
      'live.started:' || v_id::text || ':' || v_passenger::text);
  end loop;
  return jsonb_build_object('session_id', v_id, 'topic', 'live:' || v_id::text, 'expires_at', v_expires);
end;
$$;
revoke all on function public.start_live_session(uuid) from public, anon, service_role;
grant execute on function public.start_live_session(uuid) to authenticated;
comment on function public.start_live_session(uuid) is
  'B38a, 03 §3.16, §4.7: the trip''s driver opens the live session of a running trip they started; locks the kill switch''s row first; tells the live seats (live.started, in-app); metadata only.';

create or replace function public.update_trip(p_trip_id uuid, p_expected_edit_seq integer, p_patch jsonb,
  p_scope text default 'occurrence', p_route_quote_id uuid default null, p_ack_late_risk boolean default false,
  p_client_request_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v_trip public.trips;
  v jsonb;
begin
  perform private.assert_driver(v_uid);
  v_response := private.idem_begin(v_uid, 'update_trip', p_client_request_id, jsonb_build_object(
    'trip_id', p_trip_id, 'expected_edit_seq', p_expected_edit_seq, 'patch', p_patch, 'scope', p_scope,
    'route_quote_id', p_route_quote_id, 'ack_late_risk', coalesce(p_ack_late_risk, false)));
  if v_response is not null then
    return v_response;
  end if;
  if p_scope is distinct from 'occurrence' then
    perform private.invalid_input('scope', case when p_scope = 'series_future' then 'not_available' else 'allowed' end);
  end if;

  select * into v_trip from public.trips as t where t.id = p_trip_id;
  if not found or v_trip.driver_id is distinct from v_uid then
    perform private.not_found('trip_id');
  end if;
  -- 03 §1.8: the trip (level 3); the core re-reads it under the lock.
  select * into v_trip from public.trips as t where t.id = p_trip_id for update;
  if v_trip.edit_seq is distinct from p_expected_edit_seq then
    raise exception using errcode = 'PT409', message = 'version_conflict',
      detail = json_build_object('edit_seq', v_trip.edit_seq)::text, hint = 'errors.version_conflict';
  end if;
  perform private.rl_hit('update_trip', p_trip_id::text,
    (private.setting('limits.trip_edits_per_day') #>> '{}')::integer, interval '1 day');

  -- Audit L4: a number the database cannot hold (1e400 as a latitude) is invalid_input, not a raw 22003 (03 §1.3). The
  -- core's own changes are undone with the sub-transaction; its other refusals pass through untouched.
  begin
    v := private.update_trip_core(p_trip_id, v_uid, p_patch, p_route_quote_id, coalesce(p_ack_late_risk, false), null,
      v_now);
  exception when numeric_value_out_of_range then
    perform private.invalid_input('patch', 'number_range');
  end;
  return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('trip_ids', jsonb_build_array(p_trip_id),
    'edit_seq', v -> 'edit_seq', 'notified', v -> 'notified'));
end;
$$;
revoke all on function public.update_trip(uuid, integer, jsonb, text, uuid, boolean, uuid) from public, anon, service_role;
grant execute on function public.update_trip(uuid, integer, jsonb, text, uuid, boolean, uuid) to authenticated;
comment on function public.update_trip(uuid, integer, jsonb, text, uuid, boolean, uuid) is
  'B36, 03 §4.2: the driver edits one occurrence; the departure, the promise and the pin with an edit quote; a number the database cannot hold is invalid_input (number_range), not a raw 22003.';

-- V-10 (08 §9, §14.2; PT-RATE-02): the members whose trip and pin searches in one Beirut day are more than
-- limits.search_flag_per_day, read from the rate-limit counters (kept 48 h). Counts only, never a coordinate.
create function public.admin_list_search_flags() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_threshold integer;
begin
  perform private.require_staff('moderator'); -- 06 §5.2: a live staff role, MFA and a recent SSO
  v_threshold := (private.setting('limits.search_flag_per_day') #>> '{}')::integer;
  return jsonb_build_object('threshold', v_threshold, 'members', coalesce((
    select jsonb_agg(jsonb_build_object('user_id', x.subject::uuid, 'day', x.day, 'searches', x.searches)
      order by x.day desc, x.searches desc, x.subject)
    from (
      select c.subject, (c.window_start at time zone 'Asia/Beirut')::date as day, sum(c.hits)::integer as searches
      from private.rate_limit_counters as c
      where c.action in ('search_trips@86400', 'search_passenger_requests@86400')
      group by c.subject, c.window_start
      having sum(c.hits) > v_threshold
    ) as x), '[]'::jsonb));
end;
$$;
revoke all on function public.admin_list_search_flags() from public, anon, service_role;
grant execute on function public.admin_list_search_flags() to authenticated;
comment on function public.admin_list_search_flags() is
  '08 §9 V-10, §14.2: members past limits.search_flag_per_day searches in a Beirut day; moderator or admin with MFA; user id, day and count only.';
