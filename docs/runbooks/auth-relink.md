# Runbook RB-AUTH-RELINK: a new client ID (stub, B100)

**Never change the production client ID.** Rotate only the client secret ([RB-03](rotation.md)).

## Purpose

Say what a new application registration would cost, and the outline of the way through it.

## Trigger

STI must replace the registration. Sign-in links each member to the identifier Microsoft gives **for that application**, so with a new client ID every existing member is refused (design 08 §5.6).

## Steps

Not written out, and **nothing of it is built**: do not change the registration before a spike of 2 to 3 hours has proven the path. The design's outline:

1. Agree a switch date with STI and tell members.
2. Before it, export the `(tid, oid)` to `user_id` list from `private.identity_links`.
3. For a limited window, a sign-in whose `tid` and `oid` are already linked moves the link to the new identity instead of being refused.
4. Close the window after 30 days and check that no account was duplicated.

## Verification

To be written with the spike.

## Rollback

Keep the old registration until the window has closed: returning to its client ID restores sign-in for members who have not been re-linked.
