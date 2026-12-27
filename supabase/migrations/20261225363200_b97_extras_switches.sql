-- B97: notification choices (B93), place-name search (B94), the console's statistics (B95) and the
-- offline trip card (B96) are on main, so their switches may be turned on and off from the console (design 03 §1.6;
-- 06 §9.10: a feature row is not editable until its own step's migration sets it so).
--
-- Only `editable` changes. Every value stays false: nothing shows until an admin turns it on, which
-- admin_update_settings audits, and that waits for the X7 gate. features.group_chat, features.instant_booking and
-- features.saved_searches stay read-only: group line reports are not landed, instant booking is not finished, and saved rides owes
-- its job's measured cost, a try-again state and a privacy notice sentence. The version is not moved (as 20261225347600_b79_urgence_switch.sql). No
-- other row changes and no function is re-created.
update public.app_settings
set editable = true
where key in (
  'features.admin_stats', 'features.notification_preferences', 'features.offline_card', 'features.place_search'
);
