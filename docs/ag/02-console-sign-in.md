# 02 · Console sign-in and MFA

> Sources: 09 §9.2 (AG, chapter 02); 06 §4; the console page C01; screenshots from the console Playwright specs (09 §9.3). Written at: B52 (draft), B109 (complete). Checked against the code on Wed 23 Dec 2026: `apps/console/src/router.tsx`, `main.tsx`, `auth/`, `components/Shell.tsx`, `supabase/config.toml`, migrations `b19_console_signin` and `b19_require_staff_sso`.

**Draft status. You cannot sign in to the console today.** The code that will drive sign-in is merged (`auth/AuthProvider.tsx`), but no page calls it. The server side of the rules is built.

## Not built yet

- The sign-in page, the return page after sign-in, the second-factor (MFA) page and the "No access" page. The addresses `/login`, `/auth/callback`, `/mfa` and `/no-access` show "Page not found" (`router.tsx`).
- A **Sign out** button, your name in the top bar, and the automatic sign-out after inactivity or after a working day.
- A check that keeps a signed-out visitor off the pages. The pages open, but the server refuses their data.
- Enrolling an authenticator app. On the local stack, authenticator codes are also switched off (`[auth.mfa.totp]` in `supabase/config.toml`), so the MFA rule below could not be met there yet.

## What the server already requires

Every staff function (except the sign-in check `admin_whoami`) checks, in this order:

1. You hold a staff role and your account is in good standing.
2. Your session passed a **second factor**. Only the database owner can switch this off (database setting `app.staff_mfa_required` set to `off`); it is on by default.
3. You signed in with your USJ account in this session **less than 8 hours ago**.

Some actions need a sign-in **less than 10 minutes old**: granting or revoking a role (the setting `wallet.step_up_max_age`, 10 by default, at most 60), banning or lifting a ban, and changing an `auth.` or `wallet.` setting.

A member without a staff role is refused, and the refusal is recorded in the audit log (at most once every 10 minutes per person) by the sign-in check `admin_whoami`, which answers any signed-in member before the second factor. A direct call to another staff function is refused without an audit entry, so the monthly review does not see it.

## When sign-in lands

The design: one button, "Sign in with your USJ account", no password on the console, then the second factor. The tokens stay in memory only, so reloading the page means signing in again. Treat this as the plan until this chapter is updated.
