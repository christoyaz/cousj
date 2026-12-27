# 09 · System administration

> Sources: 09 §9.2 (AG, chapter 09); 06 §5.7, §9.6, §9.11; RB-MFA-RESET; the configuration reference (CR); the deletion-requests runbook (08 §20); index OQ-EB-21; DG 05; 01 §8.4.1. Written at: B52 (draft), B109 (complete). Checked against the code on Wed 23 Dec 2026: `infra/scripts/bootstrap-admin.sh`, `deploy.sh`, `apps/console/src/pages/staff/`, `apps/mobile/src/features/privacy/`, migrations `b03c_audit_log`, `b09_identity_roles_hooks`, `audit_lows`, `b43_*`; `docs/runbooks/README.md`.

**Draft status.** Written from the code. No step here has been run on a host for this chapter (UNVERIFIED). Console sign-in has been run only on a local stack (chapter 02), so the console steps have not been used on a server.

## (a) The first admin, and break-glass

Use this for the first admin, or when every admin is locked out.

1. The person has signed USJ's staff confidentiality commitment.
2. The person signs in once **in the app**, so their account exists.
3. Find their tenant id and object id (in Entra: the user's Object ID; on a test stack: the persona's `oid`).
4. On the server, as the database owner (STI in production):

```
rel=$(basename "$(readlink -f /opt/cousj/current)")
sudo env COUSJ_RELEASE="$rel" \
  BOOTSTRAP_PSQL='docker compose --project-name cousj --env-file /opt/cousj/.env -f /opt/cousj/current/infra/compose/docker-compose.yml exec -T db psql -U postgres -d postgres' \
  /opt/cousj/current/infra/scripts/bootstrap-admin.sh --tid <tenant-id> --oid <object-id>
```

This has not yet been run on a host (see [DG 06a](../dg/06a-first-deployment.md)).

The script never takes an e-mail. It refuses an unknown person, an inactive account and someone who is already admin. It records `role.bootstrap` in the audit log.

## (b) Grant and revoke roles

On **Staff and roles** (`/staff`, admins only). The table shows name, account, roles, last console sign-in and MFA enrolled.

- **Grant:** find the member under **Grant a role**, choose the role, write a reason that says the confidentiality commitment is signed, type `GRANT`, **Confirm grant**. Granting admin notifies the other admins.
- **Revoke:** press **Revoke**, write a reason, **Confirm revoke**. It takes effect at once.

Both need a sign-in less than 10 minutes old (by default). You cannot change your own role. The **last active admin** cannot be revoked, and suspensions and bans are built so that one admin stays active. A ban removes the member's roles.

![Staff and roles page with an admin, a moderator and the Grant a role search](img/09-staff-roles.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as an administrator._

![Dialog to grant the moderator role, with a reason and the typed word GRANT](img/09-grant-dialog.png)

_Made by `pnpm docs:screenshots` from a local stack with the fictitious demo data, signed in as an administrator._

## (c) A lost authenticator

There is no self-service reset. The runbook is [RB-MFA-RESET](../runbooks/mfa-reset.md) (never run on staging): STI deletes the person's factor and the person's sessions with database access, records `mfa.reset` with the ticket number as the reason, and the person enrols again. One gap today: `mfa.reset` is not in the audit log's list of actions, so the normal audit function would refuse it.

## (d) Settings and flags

| What                                   | Who                      | How                                                                                                                      |
| -------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Rules and app settings                 | admin                    | the console pages, with a reason (chapter 07)                                                                            |
| Read-only settings, most feature flags | the developers           | a reviewed database change (migration)                                                                                   |
| Server variables and secrets           | STI or the host operator | the host's environment file, then a deployment; names in the [configuration reference](../generated/config-reference.md) |
| `app.staff_mfa_required`               | database owner           | keep it on                                                                                                               |

Do not edit the settings table by hand: it skips the audit log.

## (e) Review the audit log

Do it **monthly and after an incident**. An administrator reads it on the console's **Audit log** page (filters by date, staff member, action and entity), which has no export. The page does not check the chain, so the database owner also uses `psql`:

```sql
select * from private.verify_audit_chain();   -- no rows means the chain is intact
select at, actor_id, action, entity, entity_id, reason
from private.audit_log
where at >= now() - interval '31 days'
order by at;
```

Look for: `role.grant`, `role.revoke` and `role.bootstrap` that nobody asked for; repeated `console.access_denied`; many `user.search` or `user.view` by one person; bans and lifts; `settings.update`. Keep the result with STI's records. After an incident, also follow the [incident chapter](../dg/13-incident-response.md). The log cannot be edited or emptied through normal database commands.

## (f) Privacy requests on a member's behalf

- **Copy of their data:** the member does it themselves in the app (Privacy, data export), also while suspended. Staff have no function to do it for them.
- **Account deletion:** a member's request is recorded by `request_account_deletion` and completed by a job in the database between the seventh and the tenth day (some cases hold it longer: [security chapter 6](../sd/06-personal-data-protection.md)). The member makes the request in the app (**Profile**, **Privacy centre**, **Delete my account**). **Not published:** the web deletion page, which is written; **no console function, by decision:** for a member who cannot sign in, an operator records the request on the server ([runbook](../runbooks/deletion-requests.md)). A request that reaches you another way goes to the person responsible for USJ's data protection. Do not delete rows by hand.
- A nightly job removes expired exports and old counters, deletes chats 30 days after the trip (unless a report or contest holds them) and takes member names off trips after 12 months. It also deletes closed reports with their evidence 12 months after they close, sanctions 12 months after they end (an open report, contest or held chat keeps them longer) and a deleted member's consents 12 months after the deletion; the console then withholds what it can no longer check for a party. Exact places, old requests, notifications, contests and marks are removed on their periods too. Audit log rows are removed after 12 months, except money actions and the newest row.

## (g) Moderation service levels

STI has not named the moderators. Defaults until then (open question OQ-EB-21): **first action on a report within 48 hours**, **contests within 5 working days**, serious cases passed to USJ's existing procedure. The console marks a report overdue after 48 hours without being taken, and a contest after 120 hours (calendar hours, so stricter than 5 working days over a weekend). No alert is sent: someone has to open the Overview.

## (h) Who may sign in

This is STI's setting on the CoUSJ application in USJ's tenant ([DG chapter 05](../dg/05-identity.md), design 01 §8.4.1). No real Entra sign-in has been run yet (UNVERIFIED).

- **Users and groups:** "Assignment required?" **No**: every tenant member may sign in. The server refuses guests and other e-mail domains. A banned member can still sign in; every ride function then refuses them; they can still download their data (refusing the sign-in itself is not built yet). Assigning groups instead needs Entra ID P1.
- **App roles** `Student`, `Teacher`, `PSG` are optional and only feed statistics.
- **Staff roles are not Entra roles.** Moderator and admin are given inside CoUSJ, as in (a) and (b).
