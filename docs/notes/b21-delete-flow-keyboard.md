# b21-delete-flow-keyboard

The account-deletion phone flow closes the keyboard before it taps the delete button.

## CHANGELOG

### Fixed

- B21: `privacy/delete-settle-first` no longer taps the keyboard in place of the delete button.
- B43: on builds with the environment ribbon, the keyboard no longer covers part of "Delete my account".

## AI-USAGE

| Date            | Step | What was done                                                                                    |
| --------------- | ---- | ------------------------------------------------------------------------------------------------ |
| Sat 26 Dec 2026 | B21  | Cloud thread (Claude Sonnet): fixed the priv-03 phone flow from the first emulator run's result. |
