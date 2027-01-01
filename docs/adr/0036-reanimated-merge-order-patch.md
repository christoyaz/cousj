# ADR 0036: a pnpm patch for Reanimated's merge order on Android (B27)

- **Status:** accepted, Sat 2 Jan 2027 (Claude, technical; the fault and the patch are the assignment of that day)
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

Carry that one line as `patches/react-native-reanimated@4.5.1.patch`. Not an upgrade: Expo SDK 57 pins 4.5.1, and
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
- **Not proven:** that this is what hid the sheet. It is the likely cause: the code has a fault that can produce what
  the recording shows, but the fault was not reproduced on purpose.
