# b48-play-check

B48, the core gate's Google Play check: a by-hand stand-in for `play-policy-insights` (the skill cannot be read here), built from `expo prebuild -p android`, the manifests of the 32 linked Android modules, the code that starts the location service, and Google's help pages (stored copies dated in the file).

Notes as built:

- `docs/gates/G-C-play-check.md`: the permissions the release app ends with, the foreground-service declaration against the app, background location (none), Data safety against the code, and the other Play items (user content, app access, privacy policy, financial features, target audience, target API 36). Findings: nothing sensitive is left in the manifest; the foreground-service draft needs the "user impact if interrupted" and use-case lines and its cadence aligned with the code (a fix at most every 10 s); the Data safety draft holds; the live position may be disclosed as ephemeral (the student's call); in-app account deletion plus a web link is the open gap, as for Apple.
- Checked again on `a7ed363f` (Thu 24 Dec 2026): the live notice before the prompt is on `main`; the home point and the
  timed lock-screen line are added to the Data safety notes.
- Not done: a Gradle build and Android's own manifest merge (no Android SDK here), the declaration video (phone), the reviewer account (USJ), the approved privacy policy URL. Nothing was submitted.
- `G-C-store-check.md` and `G-C.md` (line S3) point to it. Store texts stay drafts: the student approves them.

## AI-USAGE

| Date            | Step | What was done                                                                                 |
| --------------- | ---- | --------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B48  | Cloud thread (Claude Sonnet): checked the Android app against Google Play's policies by hand. |
| Thu 24 Dec 2026 | B48  | Cloud thread (Claude Sonnet): checked every line of the core gate record again on `a7ed363f`. |
