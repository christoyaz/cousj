# Runbook: a request to delete an account (B100)

Members delete their own account in the app (Profile, Privacy centre, "Delete my account"). **There is no administrator's tool in the console**, and the web deletion page is written but not published (`www-pending/`). This page is the hand procedure for a request from someone who says they cannot use the app, and how to watch the deletions that are recorded.

## Purpose

A member's request is answered, and nobody deletes rows by hand.

## Trigger

A request that reaches staff (e-mail, in person), or `ops-health` or `job_runs` reporting overdue deletions.

## Steps

**A request that arrives from a person** (the PC manager's decisions for the student, 26 Dec 2026)

1. Ask them to install the app again, sign in and delete the account there. That is the whole procedure when it works.
2. If they cannot, **prove who they are by their USJ sign-in**. An e-mail asking for it is not proof. Someone who has left USJ and cannot prove it that way waits for the student: change and disclose nothing.
3. **Send a notice to the account's USJ address** saying that a deletion was asked for, and wait long enough for the owner to answer.
4. Find the member's id (the address of their page in the console ends with it). On the host, as root, with `compose` as in [this index](README.md#commands-on-the-host), run the call **without** a confirm value first. It reports what would be cancelled and changes nothing:

   ```sh
   compose exec -T db psql -U supabase_admin -d postgres -c \
     "select private.operator_request_deletion('<member-id>', '<reason, no names>', '<ticket>')"
   ```

5. Read the report (trips, seats and requests that will be cancelled; a running trip or an open dispute; a running suspension or an open report also holds the completion until the tenth day, and is not listed). Then run the same call with `'record'` as the fourth value. This cannot be undone: the member's upcoming trips and seats are cancelled and the other people told, and the member is signed out.

The ticket is up to 40 letters, digits, dots, dashes or underscores, such as `DEL-12`. A run of 8 to 15 digits, even split by dashes (`DEL-2026-0012`), is read as a phone number and refused; keep the number short. A reason holding an e-mail address, a phone number or a coordinate is refused too. Put no name in the reason: the call cannot detect one.

The call refuses an unknown id and any staff account (remove the role first). A second call changes nothing in the date or the record. The audit log holds the reason and the ticket, and says an operator made it. There is no console button, by decision.

**Deletions already recorded** (by the member in the app, or by an operator as above)

The job `complete-deletions` runs every 10 minutes and completes a request from the seventh day; it is due by the tenth. A running trip or an open case can hold it longer ([security chapter 6](../sd/06-personal-data-protection.md)).

1. As root, with `compose` as in [this index](README.md#commands-on-the-host):

   ```sh
   compose exec -T db psql -U supabase_admin -d postgres -c \
     "select started_at, rows, error from private.job_runs where job = 'complete-deletions' and error is not null order by id desc limit 5"
   ```

2. `deletions_overdue: <n>` means `n` requests are past their due date. Find why in the database log and the cases that hold them; then see [RB-JOBS](jobs.md).

**After a restore**, deletions made after the backup are gone from the restored data: follow "Old data comes back with a restore" in [backups](backups.md).

## Verification

The last runs of the job have no error.

## Rollback

A completed deletion cannot be undone (only a restore brings the data back, and the deletion must then be made again).
