# Staging stepped first-search run, Sat 26 Dec 2026

One run of `tools/load/search-steps.ts` (part of B101, ADR 0032) on our staging host, 08:53:14 to 08:58:28.9Z, through the
`search-trips` function as the app does. The student's PC manager gave the go on pull request 1137 (08:52Z) and watched the
host; the limits were the student's of 25 Dec 2026 (07:51Z): at most 20 fictitious members, never staff, reads only, stop above
1 % failures, token file deleted after the run. Tokens were minted at 08:49 to 08:51Z (20 sign-ins, none refused; the same 20 had signed in
at 06:49 to 06:51Z for the missed slot below); the file was deleted when the run ended (checked at 08:59Z). No deploy in any of the five states and an empty merge queue at 08:49Z and at
the start. An earlier slot (06:56Z) did not run: the go did not come, the token file was deleted at 07:13Z.

## What the client saw (times from the machine that ran the tool, so they include the network)

| Step                 | Start (UTC)  | End (UTC)    | Searches | Good | Min ms | Median ms | Max ms |
| -------------------- | ------------ | ------------ | -------- | ---- | ------ | --------- | ------ |
| 1: 5 at once         | 08:53:14.398 | 08:53:15.297 | 5        | 5    | 694    | 733       | 846    |
| 2: 10 at once        | 08:55:45.377 | 08:55:46.270 | 10       | 10   | 670    | 799       | 887    |
| 3: 20 at once        | 08:58:16.371 | 08:58:17.996 | 20       | 20   | 634    | 1,446     | 1,620  |
| 4: the same 20 again | 08:58:27.999 | 08:58:28.898 | 20       | 20   | 522    | 590       | 897    |

55 searches, 55 good (a 200 with a results list), none failed; the 1 % stop never came near. All times, step 3 sorted: 634 673
675 775 933 1008 1144 1244 1266 1360 1446 1464 1495 1506 1520 1520 1533 1538 1538 1620; step 4 sorted: 522 523 527 530 531 534 545
562 565 580 590 623 626 653 657 665 670 837 888 897.

**Step 3 is not 20 cold first searches.** The members are the first 5, 10 and 20 of one file, so 10 of the 20 in step 3 had
searched before (5 in step 2 as well); a pure first-search reading would need 20 members who have not searched. Step 3 against
step 1 gives only a rough idea of the cost of a burst, since half of step 3 had searched before. The only cold burst of 20 through the
function on staging so far is run 3 of `2026-12-24-staging-reads.md`, in other conditions (see Reading).

## What the host saw (the PC manager's read-only samples, 08:52:41 to 09:00Z, one about every 3 s)

- Memory: available never below 5,084 MB (5,288 at the start); no balloon dip inside the run.
- Load average: at most 1.66, measured before step 1; the busiest one-second CPU sample was 51 %. The samples are 3 s apart and
  a step lasts 0.9 to 1.6 s, so they can miss a short peak: **not the peak of a step**.
- Functions log: 55 `POST /search-trips 200`, 55 `ok`, no `ok_estimates_only`, no 504, no 500; 6 workers booted.
- `pg_stat_statements` for the search, read before and after, not reset: 810 to 865 calls, 58,859 to 63,170 ms, so 55 calls
  took 4,311 ms, 78 ms each on average. The recorded maximum (1,821 ms) did not change, so no search of this run took longer
  than that in the database; a maximum for this run alone cannot be given.

## Reading

The 78 ms is the average of the `search_trips` statement alone. A refined search also asks `trip-quote` for the top rows (routing
and its own database calls, `supabase/functions/search-trips/handler.ts`), and that time is not in the 78 ms. So the figures say
that the one search statement is small beside the 0.5 to 1.6 s the client saw, and nothing more about where the rest goes:
the network, the gateway, the function, the refine and waiting all fit. In step 3 a queue on the host's 2 processors is likely
(20 searches at 78 ms of elapsed statement time are about 0.8 s for two), but these figures do not prove it: it is likely, not
shown. The warm repeat of the same 20 (step 4, median 590 ms, 10 s after step 3) has a lower median than step 1 (733 ms), and
a higher maximum (897 against 846 ms).

The median column is the upper middle value the tool prints; for an even count the usual median is 791.5 (step 2), 1,403
(step 3) and 585 ms (step 4). There is no like-for-like comparison with 24 Dec: run 3 of `2026-12-24-staging-reads.md` had 20 cold first searches after a
functions restart, with median 1.96 s (min 1.14 s, max 2.85 s) and failures, in other conditions; this run's step 3 is a burst
where half had searched before.

## Not shown

Any write path; more than 20 members; the Realtime fan-out on staging; a run of 20 members who had never searched; the
per-step peak of CPU or memory; a maximum database time for this run alone. The student's PC manager decided on 26 Dec 2026
that this is enough for now: no larger run and no further staging run without a new reason.

**Correction, Sat 26 Dec 2026 (read from the code, not measured).** With routing off, `search-trips` logs `ok` only
when `search_trips` returned no rows; a search with any match logs `ok_estimates_only`
(`supabase/functions/search-trips/handler.ts`, `rank.ts`). This run logged 55 `ok` and no `ok_estimates_only`, so its
55 searches returned no trips. Its times are those of searches with no match; a search with matches does more work.

The likely reason: `search-steps.ts` searches CFDSS, to campus, **tomorrow** at 07:50. The demo's one-off trip that
matches it is on the day after the demo data is reset (`supabase/seed/demo.json`), and its weekly series for that campus
and time runs on Tuesdays and Thursdays (`demo-series.json`). The run searched Sunday 27 Dec; the last staging reset in
our records is 23 Dec, and the nightly reset had not run. Not checked on the host.

**Correction to the correction, Sat 26 Dec 2026.** The student's PC manager wrote on PR 1176 that the staging data is from
the reset of 24 Dec, not 23 Dec. The conclusion does not change: the run searched Sunday 27 Dec, and the one-off demo trip of
a 24 Dec reset is dated 25 Dec.
