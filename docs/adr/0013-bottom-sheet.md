# ADR 0013: the bottom sheet library, `@gorhom/bottom-sheet` 5.2 (B33)

- **Status:** accepted, Sat 28 Nov 2026 (the student approved, the same day, adding the Core libraries of
  05 §1.3, each step only what it uses, with an ADR row, a licence line and a $0 cost; Claude chose the version)
- **Step:** B33 (requests and invites), its screen part: the `ConfirmSheet` that M29's "Accept anyway?" uses
- **Design:** 07 §5.10 (`ConfirmSheet`, S0-67: "`@gorhom/bottom-sheet`'s `BottomSheetModal` with a
  backdrop"); 05 §1.3 (`@gorhom/bottom-sheet` **5.2.x**, MIT), §4.9; ADR 0005, ADR 0010

## Context

S0-67 made every confirmation with a consequence a sheet from the bottom over a scrim (D2), not a centred
dialog, and 07 §5.10 names the library that draws it. 05 §1.3 lists the same library for the map screens'
three-height sheet (`AppBottomSheet`, MOB-05), which comes later. M29's "Accept anyway?" (S0-108) is the
first confirmation built, so the library arrives with it.

## Decision

| Package (in the app, `dependencies`) | Version (locked)                               | Used for                                                      | Licence | Cost |
| ------------------------------------ | ---------------------------------------------- | ------------------------------------------------------------- | ------- | ---- |
| `@gorhom/bottom-sheet`               | 5.2.14 (`~5.2.14`)                             | `BottomSheetModal`, its backdrop and provider: `ConfirmSheet` | MIT     | $0   |
| `@gorhom/portal`                     | 1.0.14 (its dependency)                        | where the modal sheet is drawn, above the screen              | MIT     | $0   |
| `invariant`                          | 2.2.4 (its dependency)                         | the library's own assertions                                  | MIT     | $0   |
| `nanoid`                             | 3.3.20 (the portal's; in the lockfile already) | the portal's keys                                             | MIT     | $0   |

1. **5.2.14, the newest 5.2 patch** (9 May 2026), so it passes the 7-day `minimumReleaseAge`; `~` keeps it in
   05 §1.3's 5.2.x. Its peers are met by what the app already has: Reanimated (the library asks for
   3.16 or any 4.x; 4.5.1 is installed, with `react-native-worklets` 0.10.1) and Gesture Handler (2.16.1
   or later; 2.32.0 is installed).
2. **Nothing native is added.** The library is JavaScript over Reanimated and Gesture Handler, both already in
   the development build, so the test app needs no new build for it. The root layout now wraps the app in
   Gesture Handler's root view and the sheet's provider (`SheetHost` in `src/ui`), which is JavaScript too.
3. **`runOnJS` inside the library.** 5.2.14 still calls Reanimated's `runOnJS`, which Reanimated 4.5 keeps as a
   re-export of the worklets' function. `CLAUDE.md`'s rule (`scheduleOnRN`, never `runOnJS`) holds for our
   code; the library's calls are its own and work on Reanimated 4.
4. **Only `src/ui` imports it.** `ConfirmSheet` and `SheetHost` wrap it, so a screen never names the library
   (07 §11.4's rule for Paper, followed by hand: the lint rail of `packages/config/eslint.js` does not list it
   yet, since adding it would change a check).
5. **Tests** use the library's own mock (`@gorhom/bottom-sheet/mock`), which draws the sheet's content at once
   and has no animation or gesture. `apps/mobile/__mocks__/@gorhom/bottom-sheet.js` hands it to every test,
   since any screen test that imports the `ui` barrel loads the library, which does not run under Jest.
   `ConfirmSheet`'s own test replaces the modal, the backdrop and the handle with a mock that draws the
   container, the backdrop and the handle it is given, with the library's accessibility defaults; screen
   tests keep the library's mock, which draws only the content; its modal's dismiss also reports the close
   (`onDismiss`), as the real sheet does at the end of its closing animation.
6. **A workaround on Android (B27, Sat 2 Jan 2027, added later).** React Native 0.86 can apply an older React tree
   after the newer one in which Reanimated opened a sheet, so the sheet goes back to its closed place behind its
   scrim. `SheetContent` (`src/ui`), the content view of `ModalSheet`, `ConfirmSheet` and `MandatorySheet`, changes
   its `nativeID` once, 250 ms after the sheet opened: one React commit, which sends every stored animated style
   again. It repairs the opening about 250 ms later, does not prevent the swap, and covers the opening only.
   `AppBottomSheet` uses the same timer in its grabber, after the opening and after each step between its heights, so
   neither the sheet, its peek nor its list is drawn again. A move that stays at the same step (a
   summary measured again, the keyboard at full height) reports no index, so it is not covered. It needs `FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS` to stay `false` in
   `apps/mobile/package.json`, and goes when React Native fixes both ways the order can turn.

## Consequences

- No permission, tracker or paid service. The licence check passes with the four MIT packages.
- The map screens' `AppBottomSheet` (MOB-05) can use the same library without another ADR row.
- Dependabot opens no routine update for it; the grouped dependency pass of each milestone takes a newer 5.2
  patch, re-running the `ConfirmSheet` tests.
