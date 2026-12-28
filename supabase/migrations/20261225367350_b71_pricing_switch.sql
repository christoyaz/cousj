-- B71: seat prices are on main, so their switch may be turned on from the console (design 03 §1.6 row
-- features.pricing; 06 §9.10: a feature row is not editable until its own step's migration sets it so).
--
-- Only `editable` changes. The value stays false: no amount shows until an admin turns it on, which
-- admin_update_settings audits. That waits for the new privacy notice, the legal ceiling's answer, the phone run and
-- the student's sign-off (docs/gates/G-X3.md). Also before it is turned on: a pin edit must write the trip's priced
-- distance, and features.vehicles must be on, since without a car a new trip can only be free and stays free.
-- The version is not moved (as 20261225350200_b77_ratings_switch.sql). No other row changes and no function is
-- re-created.
update public.app_settings
set editable = true
where key = 'features.pricing';
