# ADR 0010: the UI dependencies, React Native Paper and the icon set (B05b)

- **Status:** accepted, Wed 11 Nov 2026 (the versions the B05b plan fixed; Claude, under the student's standing goal)
- **Step:** B05b (theme, primitives and gallery), its first part: the theme, the text roles and the icons
- **Design:** 07 UI-1, UI-6, §3.3, §4, §11.1, §11.4; 05 §1.3, D4; 09 §2.3, §4.14; ADR 0005

## Context

B05b draws the first things on screen: the Paper theme from the tokens, `AppText`, `AppIcon` and the icon tile.
07 UI-1 makes React Native Paper 5.15.x the design library, "pinned; not the 6.0 alpha", and UI-6 draws every
icon with Material Design Icons through `@expo/vector-icons`. The repository rule asks for an ADR, a licence
line and a cost row for each new dependency.

## Decision

| Package (in the app, `dependencies`) | Version (locked)              | Used for                                                                                 | Licence                        | Cost |
| ------------------------------------ | ----------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------ | ---- |
| `react-native-paper`                 | 5.15.3, pinned exactly        | the MD3 components and the theme (07 UI-1, §11)                                          | MIT                            | $0   |
| `@callstack/react-theme-provider`    | 3.0.9 (Paper's dependency)    | Paper's theme context                                                                    | MIT                            | $0   |
| `color`                              | 3.2.1 (Paper's dependency)    | Paper's colour maths (ripple and disabled tones)                                         | MIT                            | $0   |
| `deepmerge`                          | 3.3.0 (the theme provider's)  | merges Paper's theme objects                                                             | MIT                            | $0   |
| `@expo/vector-icons`                 | 15.1.1 (Expo 57 pins ^15.0.2) | `MaterialCommunityIcons`, which `AppIcon` and Paper's icon props draw with (07 UI-6, §4) | MIT (the MDI font: Apache-2.0) | $0   |
| `expo-font`                          | 57.0.4                        | loading the brand font                                                                   | MIT                            | $0   |
| `@expo-google-fonts/inter`           | 0.4.2                         | the Inter ExtraBold file                                                                 | MIT AND OFL-1.1                | $0   |
| `@cousj/design-tokens`               | workspace                     | the tokens and the icon map (B05a)                                                       | Apache-2.0 (ours)              | $0   |

`use-latest-callback` (0.2.6) and `color-string` were already in the lockfile. Every package above is MIT, except the Inter package (MIT AND OFL-1.1);
the Material Design Icons font inside `@expo/vector-icons` is Apache-2.0, an OSI licence the licence check
accepts.

1. **Paper 5.15.3, exactly, not 5.15.4.** 5.15.4 (2 Nov 2026) is npm's `latest` and older than 7 days, but the
   Paper facts 07 relies on were read in 5.15.3's source (`[V, Paper 5.15.3]`: the one-line `Button` label,
   `configureFonts`' merge, `CheckboxIOS`). An exact pin keeps the code on the version the design checked.
   5.15.3 was published on 26 May 2026, so it passes `minimumReleaseAge`, and pnpm's `trustPolicy:
no-downgrade` accepted it at install. Dependabot already ignores every version update of it through
   the `react-native-*` rule of `.github/dependabot.yml`; a bump is taken by hand, re-reading the Paper
   sources that `src/ui/OVERRIDES.md` lists.
2. **`@expo/vector-icons` at Expo's pin**, installed with `node tools/expo.ts development install
@expo/vector-icons` (`^15.1.1`, inside Expo 57's `^15.0.2`). Its peer `expo-font` (57.0.4) comes through
   `expo`. Dependabot ignores its major, minor and patch updates, like every Expo-pinned app package
   (`tools/ci/gate-wiring.test.ts`), so it moves only with `expo install --fix`.
3. **The brand font (added Wed 23 Dec 2026, B05b, S-UI-1):** `expo-font` as a direct dependency (`~57.0.4`, MIT,
   already in the build as part of `expo`, so no new native build) and `@expo-google-fonts/inter` 0.4.2 (MIT AND
   OFL-1.1; both free). Only the ExtraBold 800 file is imported. It is loaded at start-up with `useFonts`, not
   embedded by the config plugin as 07 §3.3 first had it, under the one family name `Inter_800ExtraBold` on both
   platforms; until it loads, or if it cannot, the headline uses the phone's font. Not yet checked on a device.

## Consequences

- No permission, tracker or new native code (`expo-font` was already compiled in); no paid service.
- `deepmerge` 3.3.0 is outside GHSA-gcqx-w48m-w2h4's range (4.2.0 to 4.3.1, read on osv.dev on Wed 11 Nov 2026),
  so the accepted advisory's reason ("never in the app's bundle", for 4.3.1) stays true.
- Paper 5.15.3's `PaperProvider` sets `theme.animation.scale` to 1 whenever it is given a theme, so the app's
  reduced-motion scale is set by an inner Paper `ThemeProvider` (07 §11.1, as amended; `src/ui/OVERRIDES.md`).
