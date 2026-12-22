-- LOCAL ONLY (B28 part 2a; decisions log, Sat 28 Nov 2026): a PLACEHOLDER live-location notice, so a driver can
-- publish on the local stack. 03 §4.2 step 11 needs the current live_location consent, whose version is the
-- newest published live_location_notice (B24's private.consent_version). This is not the real text: the
-- student writes it (the manual-tasks doc, item 7). Only supabase/config.toml's local seed list names this file;
-- the reference rows (campuses, holidays) are in the migration 20261222160000_b23_reference_rows.sql, which every
-- environment runs; supabase/seed.sql holds no rows.
insert into public.legal_documents (kind, version, title, body_md, published_at)
values ('live_location_notice', 'live_location@v2', 'PLACEHOLDER live-location notice',
  'PLACEHOLDER: not the real text. The local stack''s stand-in for the live-location notice, so trips can be published.',
  -- 30 days back, as the fixtures date it, so any later version a test publishes is the newer (B28 round 1).
  now() - interval '30 days')
on conflict (kind, version) do nothing;
