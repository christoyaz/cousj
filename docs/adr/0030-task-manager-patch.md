# ADR 0030: a pnpm patch for expo-task-manager's persisted job (B38a)

- **Status:** accepted, Thu 24 Dec 2026 (the student's decision of that day, via the PC manager; Claude, technical)
- **Step:** B38a, the live-location task. **Design:** 04 §5.3, 08 L-2, §16.2, §23

## Context

The Android run 51509266795 (24 Dec 2026) crashed the app seconds after the driver tapped Start trip and allowed
location, and again after reopening: `FATAL EXCEPTION main, Unable to start receiver
expo.modules.taskManager.TaskBroadcastReceiver, IllegalArgumentException: Requested job cannot be persisted without
holding android.permission.RECEIVE_BOOT_COMPLETED` (from `LocationTaskConsumer.reportLocationsImmediately`,
`TaskManagerUtils.updateOrScheduleJob`). expo-task-manager 57.0.24 builds every job it schedules with
`setPersisted(true)` (`TaskManagerUtils.createJobInfo`, the only place a job is built, merged jobs included), and
Android refuses that unless the app holds `RECEIVE_BOOT_COMPLETED`. `app.config.ts` blocks that permission on purpose
(08 §16.2, the student's answer of 9 Dec 2026), and the module catches only `IllegalStateException`, so the refusal
ends the process. The crash repeated after reopening because the module restores its registered task on process start
(`TaskService.restoreTasks`) and the location updates restart with it.

## Decision

Patch the module with pnpm (`patches/expo-task-manager@57.0.24.patch`, registered in `pnpm-workspace.yaml`, as the
repository already does for four other packages): `setPersisted(true)` becomes `setPersisted(false)`. Nothing else
changes. Do **not** add `RECEIVE_BOOT_COMPLETED`, and no guard is touched.

- **Why a non-persisted job is enough.** The job only hands the fixes the task collected to the app's JavaScript task.
  A non-persisted job survives while the app's process lives and is dropped by a reboot or a process death. The live
  location is foreground only (08 L-2): after a restart nothing may resume, and the task already stops itself then
  (`live-task.ts`: a delivery with no active session calls `stopUpdates`). Nothing in the module reads the persisted
  flag: the job's extras, its merge near Android's job limit and its cancel by id work the same.
- **A job left over from an earlier start** cannot exist on this app: the persisted job was refused on its first
  schedule, in every build so far, since the permission was never in the manifest.
- **What a lost patch does:** the crash comes back. `tools/checks/task-manager-patch.test.ts` fails when the patch is
  not registered for the exact locked version, when the lockfile does not name it, when the patch changes more than that
  one flag, when the installed module still builds a persisted job, or when the permission block in `app.config.ts`
  is removed in its place.
- **Updating the module** moves the version: pnpm then refuses the patch that no longer matches and the test fails;
  re-do the patch for the new version (`pnpm patch expo-task-manager@<version>`), and check upstream first: a release
  that no longer persists its jobs makes the patch unnecessary.

| Tool                        | Version | Licence | Cost |
| --------------------------- | ------- | ------- | ---- |
| expo-task-manager (patched) | 57.0.24 | MIT     | $0   |

## Consequences

- Only an Android run on a device or emulator proves the fix; nothing here was run on one. The arrival flow of the
  next Android run is the proof.
- The patch is compiled with the app by Gradle, so a build that installs without applying patches (a build that skips
  `pnpm install` from the lockfile) would still crash; the guard test reads the installed source for that.
