# ADR 0036: a pnpm patch for Reanimated's merge order on Android (B27)

- **Status:** on hold, Sat 2 Jan 2027: **not a cure for the vanishing sheet**, or not alone (see "What the runs showed").
  It stays on its branch and does not land until the comparison and the reading of the lost opening are done
- **Step:** B27, the sheets. **Design:** 05 §2, 09 §5.6

## Context

In Android run 53188859582 (1 Jan 2027, API 34, all animations off) the flow `look/search` tapped "Post my request":
the sheet was drawn for one frame, then it was gone for 30 seconds while the scrim stayed. The second attempt passed.
The PC manager's count of the recordings of six days of runs (2 Jan 2027): about 1 such case in 210 sheet openings.

Reanimated queues every update of a view and hands the whole queue to one commit. When a commit holds two updates of
one view, `mergeProps` (`Common/cpp/reanimated/Fabric/ShadowTreeCloner.cpp`) folds them. On iOS it applies them in
order, so the newest wins. Its Android branch calls `folly::dynamic::merge(props, newPropsDynamic)`, and folly keeps
the value of the second argument, so the **oldest** wins. A sheet whose first update is "below the screen" and whose
second is "open" can then be committed below the screen. No animation moves it again, since it is already at rest;
only a later React commit would put the newest value back, and whether one came in those 30 s was not checked. Read in
the sheet library, the sheet's style follows two values (its position, and its index, which makes it see-through while
closed) and the scrim's follows one, so the sheet can get two updates where the scrim gets one. That fits a sheet
that goes while its scrim stays; it was not measured.

Upstream fixed it with one swapped line: pull request 10052, picked to `4.5-stable` by pull request 10209 (commit
00917d082, 11 Aug 2026). Read in the source of each tag: 4.5.1, 4.5.2 and 4.5.3 have the old order; 4.5.4 and 4.5.5
have the new one. Upstream describes a sticky header that jumps back for a frame, not a sheet.

## Decision

On its branch, carry that one line as `patches/react-native-reanimated@4.5.1.patch`. Not an upgrade: Expo SDK 57 pins 4.5.1, and
4.5.5 also rewrites the layout-animation proxies and the settled-style registry, too much to take just before the
submission. The library ships no prebuilt Android binary, so Gradle compiles the patched source.
`tools/checks/reanimated-patch.test.ts` fails if the patch is lost. The patch goes away when Expo
SDK 57 accepts 4.5.4 or later: that upgrade removes the patch and the test together.

`FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS` stays off (upstream issue 10805, a different fault with the same look).
No retry, no longer wait and no override of reduced motion is added.

| Tool                              | Version | Licence | Cost |
| --------------------------------- | ------- | ------- | ---- |
| react-native-reanimated (patched) | 4.5.1   | MIT     | $0   |

## Consequences

- It touches every animation on Android (not iOS, whose branch is unchanged): views that got two updates in one
  commit now show the newer one.
- It is a native change: a phone build made before it keeps the old merge order until it is built again.
- The merge order is a real fault of the library, by its source and upstream's own fix. That it had any part in hiding
  the sheet is not shown.

## What the runs showed

- **Patched build, run 53215858826** (2 Jan 2027, API 34, animations off; Reanimated compiled from the patched source
  in that run). "Post my request" over the search results: 200 openings, **1 lost** (opening 29: the scrim and no
  sheet, the same fault). The confirm sheet of the developer gallery: 200 openings, none lost.
- So the patch does not cure the fault, or not alone; the cause is open. One loss in 200 here and about one in 210
  before the patch cannot tell the two builds apart.
- **Comparison, held back:** a run with log lines comes first (the order in which mounts reach Android); this follows only
  if it still answers something. Plan: the same loop, six times per run (suite `sheets-compare`), three runs on this branch and
  three on a branch without the patch: 3600 openings each. That finds a fourfold difference about 8 times in 10 and
  a twofold one only about 1 time in 3 (two-sided 5 %, at 1 loss in 200 without the patch).
