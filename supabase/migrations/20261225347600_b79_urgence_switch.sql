-- B79: the emergency screen (M50) is on main, so its switch may be turned on from the console (design 03 §1.6 row
-- features.urgence; 06 §9.10: a feature row is not editable until its own step's migration sets it so).
--
-- Only `editable` changes. The value stays false: nothing of X5 shows until an admin turns it on, which
-- admin_update_settings audits. The version is not moved (as 20261222100000_b38a_live_switch_on.sql): the first
-- console save names version 1. No other row changes and no function is re-created.
update public.app_settings
set editable = true
where key = 'features.urgence';
