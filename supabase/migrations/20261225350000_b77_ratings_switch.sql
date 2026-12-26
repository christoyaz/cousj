-- B77: ratings and reliability counts (M48, M49, the cards) are on main, so their switch may be turned on from the
-- console (design 03 §1.6 row features.ratings; 06 §9.10: a feature row is not editable until its own step's
-- migration sets it so).
--
-- Only `editable` changes. The value stays false: nothing of X4 shows until an admin turns it on, which
-- admin_update_settings audits. That waits for the new privacy notice, the phone run and the student's sign-off
-- (docs/gates/G-X4.md). The version is not moved (as 20261225347600_b79_urgence_switch.sql). No other row changes
-- and no function is re-created.
update public.app_settings
set editable = true
where key = 'features.ratings';
