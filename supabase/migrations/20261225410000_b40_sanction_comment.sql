-- B40: 20261224111000 re-commented admin_apply_sanction from 20261220150000's text, which dropped the sentence
-- 20261220190000 had added about the lock the function still takes. Comment only: the function, its grants and its
-- callers are unchanged.
comment on function public.admin_apply_sanction(uuid, text, text, text, uuid[], uuid) is
  'Warns, suspends or bans a member (06 §9.3, 03 §3.17): moderator with MFA (a ban: admin with a step-up), a reason of 10 to 500 characters, never oneself, staff only by an admin; ends what the suspension or ban covers and signs the member out, closes the reports it names, tells the member and the reporters; one audit row. A ban or a suspension locks the admin rows first and checks the actor''s standing again under the lock (one admin stays active).';
