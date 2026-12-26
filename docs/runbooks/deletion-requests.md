# Runbook: a request to delete an account (B100)

**The administrator's tool is not built**, and neither is the web deletion page (B43). A member deletes the account in the app (**Profile**, **Privacy centre**, **Delete my account**). This page says what to do until it is, and how to watch the deletions that are recorded.

## Purpose

A member's request is answered, and nobody deletes rows by hand.

## Trigger

A request that reaches staff (e-mail, in person), or `ops-health` or `job_runs` reporting overdue deletions.

## Steps

**A request that arrives from a person**

1. Do not act on it yourself: staff have no function to request or make a deletion for a member, and a hand-written `delete` leaves data behind and breaks the records.
2. Pass it to the person responsible for USJ's data protection (AG 09), with the date it arrived. Say that staff have no deletion tool and that the member can do it in the app.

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
