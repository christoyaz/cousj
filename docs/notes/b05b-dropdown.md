# b05b-dropdown

Issue 1418 list H item 5, look only: Faculty and Campus on Edit profile (M44) and About you (M06b) are two
drop-down fields that open a list sheet (`DropdownField`, S0-141), in place of the walls of chips. Each option
keeps its radio role and name; the phone flows open the field before they pick. Once a list has loaded, "Faculty" and "Campus" are no longer headings; each is named in its field. Not yet
run on a device.

## CHANGELOG

### Changed

- B05b: Faculty and Campus are drop-down fields, as the approved boards draw them.

## AI-USAGE

| Date            | Step | What was done                                                                |
| --------------- | ---- | ---------------------------------------------------------------------------- |
| Mon 28 Dec 2026 | B05b | Cloud thread (Claude Sonnet): a drop-down field for M44 and M06b, red first. |

## decisions-log

| Date            | Id     | Decision                                                                                                                                                       | Recorded in full |
| --------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Mon 28 Dec 2026 | S0-168 | `src/ui` now has a drop-down field, so M44 and M06b draw Faculty and Campus as S0-141 says; this replaces the radio chips chosen for B24 and B26 (22, 24 Dec). | this row         |
