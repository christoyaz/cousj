# 01 · Who runs CoUSJ

> Sources: 09 §9.2 (AG, chapter 01); 06 §1.1, §5.1. Written at: B52 (draft), B109 (complete). Checked against the code on Wed 23 Dec 2026: `supabase/migrations` (`private.require_staff`, the `admin_*` functions).

**Draft status.** The two staff roles and their limits are enforced by the database. **Console sign-in has been run only on a local stack** (chapter 02), so none of the screens below has been used with a real staff account. It is written from the code. This chapter has no screenshot.

## Two staff roles

| Role          | Who gives it                                                                      |
| ------------- | --------------------------------------------------------------------------------- |
| **Moderator** | an admin, on the **Staff and roles** page                                         |
| **Admin**     | the first one by a script on the server; later ones by another admin (chapter 09) |

An admin can do everything a moderator can. Everyone else is a member and has no access to the console. Staff stay ordinary members in the app. "Student", "teacher" and "PSG" give no power and are not staff roles.

## Who may do what

| Task                                                                | Moderator                  | Admin                      |
| ------------------------------------------------------------------- | -------------------------- | -------------------------- |
| Overview, report queue, contests                                    | yes                        | yes                        |
| Find and view a member                                              | yes (no e-mail shown)      | yes (e-mail shown)         |
| Warn, suspend 7 or 30 days, lift a suspension                       | yes, not on a staff member | yes                        |
| Ban, or lift a ban                                                  | no                         | yes, after a fresh sign-in |
| Escalated reports, reports about a staff member, reopening a report | no                         | yes                        |
| Read the rules                                                      | yes                        | yes                        |
| Change rules or app settings                                        | no                         | yes                        |
| List staff, grant or revoke a role                                  | no                         | yes, after a fresh sign-in |
| Campuses, their gates and the calendar (other places: server only)  | read                       | read and change            |

## Limits on everyone

- Nobody acts on themselves, or on a report or contest they are a party to (chapters 03 and 04).
- Every decision needs a written reason of 10 to 500 characters.
- Decisions, and the opening of a member or a report, are written to the audit log (chapter 09).
- The console has no chat reader outside a report, no live map and no member list.
- Before getting a role, a person signs USJ's staff confidentiality commitment. The server cannot check this; the admin who grants the role does.
