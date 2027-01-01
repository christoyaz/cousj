# b21-dev-client-restart

demo-chain failed twice on 949b01471 (run 53192842703) at the opening logo. It was the test, not the app: the device
log shows `launchApp` with `clearState` starting the app about 1 s after the wipe, then Android's "Destroy timeout of
remove-task" killing the new process. On Android the flows now stop and clear the app, pause 3 s, then launch it once
without clearing. No second launch and no retry was added, so a real hang on the logo still fails. iOS is unchanged.

## AI-USAGE

| Date           | Step | What was done                                                                         |
| -------------- | ---- | ------------------------------------------------------------------------------------- |
| Fri 1 Jan 2027 | B21  | Cloud thread (Claude Sonnet): the Android flows clear the app, pause, then launch it. |
