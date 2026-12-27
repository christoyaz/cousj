# b70-settle-test-locks

The seat settlement database test failed once in the merge queue with "deadlock detected": it dropped a trigger on
the trips table while holding the bookings table, against a running job. Its two fault triggers are now made once at
the start, and a fault is switched by replacing the trigger's function, so no table is locked later. Same assertions.

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Sun 27 Dec 2026 | B70  | Cloud thread (Claude Sonnet 5.6): no late table lock in the settlement test. |
