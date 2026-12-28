-- B91: what saved rides owed before its switch could be set is on main: the matching job is capped at 1000 searches a
-- run and records its run while the extra is off, and the app's alert page has a try-again. So features.saved_searches
-- may be turned on and off from the console (design 03 §1.6; 06 §9.10).
--
-- Only `editable` changes. The value stays false: nothing shows until an admin turns it on, which admin_update_settings
-- audits, and that waits for the privacy notice that names saved rides. The version is not moved (as
-- 20261225350200_b77_ratings_switch.sql). No other row changes and no function is re-created.
update public.app_settings set editable = true where key = 'features.saved_searches';
