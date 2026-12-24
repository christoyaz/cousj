# b43-export-config

B43 (the core run of the Android runner, 24 Dec 2026, fault c): the data export answered `POST 500 config`. `export-my-data` refuses to run
without the public address of the API (the origin of its links) and builds http links only while `APP_ENV` is `local`; the local stack gave
the functions neither (the Supabase CLI drops any function variable that starts with `SUPABASE_`, so `SUPABASE_PUBLIC_URL` never arrives
there). `[edge_runtime.secrets]` now maps `COUSJ_PUBLIC_API_URL` and `APP_ENV` (from `COUSJ_STACK_APP_ENV`), and `tools/dev/lan-env.ts`, which
`pnpm dev:up` and the CI step run, sets them for the stack from the same LAN address as the sign-in host. Staging is unchanged and already
right: its functions container takes `SUPABASE_PUBLIC_URL` from the host settings, and preflight refuses a value that is not
`https://api.<domain>`. The page also keeps a failed request written on it (an alert line, announced to screen readers, cleared by the next request, or by a later read that shows the export was made when the answer had been lost), because the
snackbar that said it was gone in seconds and a member saw only "Request my data" again. Checked on the pinned CLI, local stack, both ways: started through `lan-env.ts` the edge runtime holds `COUSJ_PUBLIC_API_URL=http://api.127.0.0.1.sslip.io:54321` and `APP_ENV=local`; started bare (as the `pr-checks.yml` stacks are) it holds neither name (an unset `env()` secret is dropped, not passed as text). Known limit, left as it is: the app's schema (`packages/schemas/src/data-export.ts`) accepts https export links only, and the local stack's link is http, so the request and the status work there but the Save or share step cannot open a link on the local stack (the Android flow stops at "Your file is ready"). Widening that check is a security call for the student, so it is not done here. The earlier branch `step/b43-export-file-left`
(the false "file left behind" log line when Storage says no such file) is taken in.

## CHANGELOG

### Fixed

- B43: the data export no longer answers 500 on the local stack and the Android test runner (the functions get the API's public address), and a failed request stays written on the page with the way to ask again.

## AI-USAGE

| Date            | Step | What was done                                                                                                                               |
| --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Thu 24 Dec 2026 | B43  | Sonnet found the missing export setting of the local stack, gave the functions their address, and kept a failed export request on the page. |

## decisions-log

| Date            | Id  | Decision                                                                                                                                                                                                                                                                                      | Recorded in full |
| --------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Thu 24 Dec 2026 | B43 | The local stack gives the functions `COUSJ_PUBLIC_API_URL` and `APP_ENV=local` through `[edge_runtime.secrets]` and `lan-env.ts` (no new secret: both are public local values); a failed export request is shown as a line on the page, not only in a snackbar. Technical call, easy to undo. | this note        |
