-- B43 (05 M58; 08 §20.7): get_privacy_summary(), the retention times "What CoUSJ keeps about you" shows. The chat
-- times are the settings a conversation's dates are stamped from (conversations.purge_after is stored), so a
-- migration that changes either setting must also restamp the open conversations. The 12 months is the
-- pseudonymisation job's cutoff (test 84 holds the two together). Open and closed as
-- list_my_consents is (03 §4.10): any member, suspended or banned included, not one being deleted.
create function public.get_privacy_summary() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.assert_not_deleted((select auth.uid()));
  return jsonb_build_object(
    'trips_months', 12,
    'chats_read_only_hours', (private.setting('chat.read_only_after_trip') #>> '{}')::int,
    'chats_delete_days', (private.setting('chat.purge_after_trip') #>> '{}')::int);
end;
$$;
revoke all on function public.get_privacy_summary() from public, anon, service_role;
grant execute on function public.get_privacy_summary() to authenticated;
comment on function public.get_privacy_summary() is
  'B43, 05 M58: the retention times the privacy centre shows; a member reads them, not one being deleted.';
