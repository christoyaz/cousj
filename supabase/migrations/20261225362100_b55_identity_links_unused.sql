-- B55 (RCM S-06; 08 §20): collect only what is needed. Nothing ever read these two columns of the IdP link: the
-- e-mail domain is derived from `email` where a rule needs it (the sign-in hook reads the provider's claim), and
-- `profiles.created_at` holds the moment of the first sign-in. No function writes either (one was generated, one
-- had a default), so no function changes. `last_sso_at` stays.
alter table private.identity_links
  drop column email_domain,
  drop column first_seen_at;
