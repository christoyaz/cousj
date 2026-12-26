# Runbook RB-MFA-RESET: a lost authenticator (B100)

The database statements were run once on a local test stack of the self-hosted images, as written; the staff page then refused the person with `mfa_required`, the audit chain stayed intact and the Audit log showed the row. **Never run on staging.**

## Purpose

Let a staff member who lost their authenticator enrol a new one. There is no self-service reset (design 06 §4.5).

## Trigger

A moderator or an administrator asks, through a ticket. **Confirm who is asking** by a second route you already trust (in person, or a known work channel) before doing anything.

## Steps

As root on the host, with `compose` standing for the command in [this index](README.md#commands-on-the-host).

1. Find the person's id, and check it is the right one:

   ```sh
   compose exec -T db psql -U supabase_admin -d postgres -c \
     "select r.user_id, r.role, p.first_name, p.last_name from public.user_roles r join public.profiles p on p.id = r.user_id order by 3, 4"
   ```

2. Delete the factor and the sessions and write the audit row, in one transaction. Replace the two values:

   ```sh
   compose exec -T db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
     -v uid='<the user id>' -v ticket='<the ticket number>' <<'SQL'
   begin;
   delete from auth.mfa_factors where user_id = :'uid';
   delete from auth.sessions where user_id = :'uid';
   insert into private.audit_log (actor_id, actor_kind, action, entity, entity_id, reason)
     values (null, 'system', 'mfa.reset', 'user', :'uid', 'MFA reset, ticket ' || :'ticket');
   commit;
   SQL
   ```

   The row is written directly because `mfa.reset` is not in the list the normal audit function accepts.

   The reset is done only when the last line is `COMMIT`, after `DELETE 1` or more for the factor. `DELETE 0` there means a wrong id or no factor: check the id. The ticket reference must not hold 8 or more digits in a row (spaces, dots and dashes do not break the row): the audit log refuses it as a possible phone number, the statements stop with `audit_log_reason_check` and **nothing is changed**. Use a shorter reference.

3. Ask the person to sign in to the console again and enrol.

## Verification

- `select * from private.verify_audit_chain();` returns no row.
- The console's **Audit log** shows the `mfa.reset` entry with the ticket.
- The person reaches a staff page only after enrolling. An access token issued before the reset lives until it expires (`JWT_EXPIRY`).

## Rollback

None: the old factor cannot be restored. The person enrols again. If the reset was made for the wrong person, they enrol again too, and the mistake is recorded as an incident ([RB-IR](incident.md)).
