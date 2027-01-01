# 02 · Console sign-in and MFA

> Sources: 09 §9.2 (AG, chapter 02); 06 §4; the console page C01; screenshots from the console Playwright specs (09 §9.3). Written at: B52 (draft), B109 (complete). Checked against the code on Wed 23 Dec 2026: `apps/console/src/router.tsx`, `main.tsx`, `auth/`, `components/Shell.tsx`, `supabase/config.toml`, migrations `b19_console_signin` and `b19_require_staff_sso`.

**Draft status. Sign-in has been run only on a local stack with a demo staff account, never on a server.** The sign-in page (`/login`), the return page (`/auth/callback`), the "No access" page (`/no-access`) and the second-factor page (`/mfa`) are built. The server side of the rules is built.

![The console sign-in page with one button](img/02-sign-in.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data._

## Sign out and the time limits

A signed-out visitor who asks for any other page is sent to `/login`. Your name and role and the **Sign out** button (an icon) are at the foot of the sidebar (in the top bar on a narrow window). You are signed out after 15 minutes without a click or a key press (a warning comes at 13), and 8 hours after you signed in to the console.

A member without staff access is sent to `/no-access`, which says why (not staff, or access paused while the account is restricted) and offers **Sign out**.

If a decision in a report, sanction, settings, staff or campus dialog is refused because your sign-in is too old or a code is owed, the dialog stays with its text and offers the authenticator code or **Sign out and sign in again** (copy what you typed first). A notice says when the browser is offline.

## What the server already requires

Every staff function (except the sign-in check `admin_whoami`) checks, in this order:

1. You hold a staff role and your account is in good standing.
2. Your session passed a **second factor**. Only the database owner can switch this off (database setting `app.staff_mfa_required` set to `off`); it is on by default.
3. You signed in with your USJ account in this session **less than 8 hours ago**.

Some actions need a sign-in **less than 10 minutes old**: granting or revoking a role (the setting `wallet.step_up_max_age`, 10 by default, at most 60), banning or lifting a ban, turning paid rides off, and changing an `auth.` or `wallet.` setting.

A member without a staff role is refused, and the refusal is recorded in the audit log (at most once every 10 minutes per person) by the sign-in check `admin_whoami`, which answers any signed-in member before the second factor. A direct call to another staff function is refused without an audit entry, so the monthly review does not see it.

## What the sign-in pages do

`/login` has one button, "Sign in with your USJ account", and no password field. It opens the sign-in provider named by the server's public settings. `/auth/callback` removes the code from the address bar, finishes the sign-in, then sends you to the Overview, `/no-access` or `/mfa`, or shows an error with a link back. `/mfa` has a staff member set up an authenticator app (QR code or key) or enter a code from the one they have, then opens the console. The session stays in memory only, so reloading the page means signing in again. None of this has been run on a host.
