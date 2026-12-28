-- B57: the car screens and calls are on main, so features.vehicles may be turned on from the console (design 03 §1.6
-- row features.vehicles; 06 §9.10: a feature row is not editable until its own step's migration sets it so).
--
-- Only `editable` changes. The value stays false: nothing of X1's cars shows until an admin turns it on, which
-- admin_update_settings audits. Photos have their own switch (features.photos), which stays not editable. The version
-- is not moved (as 20261222100000_b38a_live_switch_on.sql): the first console save names version 1.
update public.app_settings
set editable = true
where key = 'features.vehicles';
