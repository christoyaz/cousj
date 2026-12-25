-- B13a (design 03 §3.20 step 4): a receipt does not remove a token the app registered again after that push was
-- sent (register_push_token moves last_seen_at): the device is there again, and deleting its token left the
-- member with no push until the app's next start. Forward-only; push_receipts_due is the window migration's with
-- that one condition added to the join.

-- replaces: svc.push_receipts_due 20261225335910
create or replace function svc.push_receipts_due() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('ticket_id', k.value ->> 'id', 'token', t.token)
    order by o.id, k.value ->> 'id'), '[]')
  from private.notification_outbox as o
  cross join lateral jsonb_array_elements(o.ticket_ids) as k
  -- A token registered again after that push is not the one the receipt speaks of.
  join public.push_tokens as t on t.id::text = k.value ->> 'token_id' and t.last_seen_at <= o.sent_at
  where o.status = 'sent' and o.sent_at > now() - interval '65 minutes' and o.sent_at <= now() - interval '15 minutes'
$$;
revoke all on function svc.push_receipts_due() from public, anon, authenticated;
grant execute on function svc.push_receipts_due() to service_role;
comment on function svc.push_receipts_due() is
  'B13a, 03 §3.20: the Expo tickets of rows sent 15 to 65 minutes ago, with their tokens, for push-receipts; a token registered again since the push is left out.';
