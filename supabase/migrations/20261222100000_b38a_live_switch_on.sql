-- B38a, the privacy kill switch is turned on (design 03 §1.6 row `features.live_location`, §3.16, §4.7; 06 §9.10; 08 L-5).
-- The headers of 20261217110000_b38a_live_sessions.sql and 20261218110000_b38a_live_ends.sql promised this step: since
-- S0-58 live sharing is core, `true` from build step B38a, and until now the row was still `false` and not editable, so
-- start_live_session refused everywhere and the geofence arrival source (report_arrival) was refused too.
--
-- Both columns change in one statement. `editable = true` is what lets an admin turn sharing off from the console
-- (admin_update_settings refuses a row that is not editable: 06 §9.10 "the privacy kill switch", 08 L-5); with the
-- value alone, nobody could stop sharing in an incident without a migration. Turning it off is already handled: the
-- trigger live_ends_switch (20261218110000, re-created in 20261220230000) ends every active session with
-- `switched_off` and tells each open channel (live.ended), start_live_session takes a FOR SHARE lock on the row
-- (20261219090000) and the topic helpers re-read it. Turning it on again revives nothing: an ended session stays ended.
--
-- The version is not moved (as 20261221240000_b45_settings_history_rules.sql did): the first console save names
-- version 1. No other flag changes: the eleven other features.* rows stay false and not editable until their steps ship.
-- No data other than this one setting row; no function is re-created; nothing here stores or reads a coordinate.
update public.app_settings
set value = 'true'::jsonb, editable = true
where key = 'features.live_location' and value = 'false'::jsonb;
