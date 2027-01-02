-- B58: the app's photo screens and calls are on main, so features.photos may be turned on from the console (06 §9.10:
-- a feature row is not editable until its own step's migration sets it so). The value stays false: no photo is read
-- or sent until an admin turns it on, which admin_update_settings audits.
update public.app_settings
set editable = true
where key = 'features.photos';
