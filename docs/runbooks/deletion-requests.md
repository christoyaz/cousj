# Runbook: a request to delete an account (B100)

Members delete their own account in the app (Profile, Privacy centre, "Delete my account"). **There is no administrator's tool**, and the web deletion page is written but not published (`www-pending/`). This page is the hand procedure for a request from someone who says they cannot use the app, and how to watch the deletions that are recorded.

## Purpose

A member's request is answered, and nobody deletes rows by hand.

## Trigger

A request that reaches staff (e-mail, in person), or `ops-health` or `job_runs` reporting overdue deletions.

## Steps

**A request that arrives from a person** (the PC manager's decisions for the student, 26 Dec 2026)

1. Ask them to install the app again, sign in and delete the account there. That is the whole procedure when it works.
2. If they cannot, identity must be proven by the member's USJ sign-in, and a notice goes to the account's USJ address before anything is recorded. An e-mail alone is not proof. Someone who has left USJ and cannot prove it that way waits for the student. Change and disclose nothing until then.
3. Then stop: **recording it is not built yet**. Only the member's own sign-in can record a request (`public.request_account_deletion`), and `svc.delete_account` refuses a member with no recorded request. Never write the request or delete rows by hand. The decided tool is a function an operator runs on the server, not a console button; until it exists, pass the request, with the date it arrived, to the person responsible for USJ's data protection (AG 09) and to the student.

**Deletions already recorded** (`request_account_deletion`, which needs the member's own fresh sign-in)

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
