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
repository already does for four other packages): `setPersisted(true)` becomes `setPersisted(false)`. Do **not** add
`RECEIVE_BOOT_COMPLETED`, and no guard is touched.

**The patch needs a second setting to reach the app.** The module ships a prebuilt Android binary
(`local-maven-repo/…/expo.modules.taskmanager-57.0.24.aar`, named by `publication` in its `expo-module.config.json`),
and Expo's autolinking links that binary instead of the Java source unless the app says to build the module from
source. The crashed run's build log showed this (`📦 expo-task-manager (57.0.24)`, the prebuilt mark), and `javap` on
the AAR shows `setPersisted(true)` compiled in. So `apps/mobile/package.json` carries
`expo.autolinking.android.buildFromSource: ["expo-task-manager", "unimodules-app-loader"]`: the second name is needed
because the module's `build.gradle` says `implementation project(':unimodules-app-loader')`, and autolinking includes
a project in the Gradle build only when it is built from source, so naming the first alone fails Gradle's
configuration ("Project with path ':unimodules-app-loader' could not be found"; round 2 of this change, proved in a
scratch Gradle build). The next build's log must read `- expo-task-manager (57.0.24)` and `- unimodules-app-loader
(57.0.2)` without the 📦. (Round 1 of this change found that the patch alone changed nothing in the APK.)

- **Why a non-persisted job is enough.** The job only hands the fixes the task collected to the app's JavaScript task.
  `setPersisted` concerns only a device reboot: a non-persisted job is dropped when the phone restarts, and JobScheduler
  may still start the app for a pending one. That is harmless here, because the live location is foreground only
  (08 L-2) and nothing may resume on its own: a delivery with no active session reaches `live-task.ts`, whose task
  calls `stopUpdates` (and a task that is not defined is unregistered by the module). Nothing in the module reads the
  persisted flag: the job's extras, its merge near Android's job limit and its cancel by id work the same.
- **A job left over from an earlier start** is not expected: the persisted job was refused on its first schedule,
  since the permission was never in the manifest of the builds that ran it.
- **What a lost patch does:** the crash comes back. `tools/checks/task-manager-patch.test.ts` fails when the patch is
  not registered for the exact locked version, when the lockfile does not name it, when the patch changes more than that
  one flag, when the installed source still builds a persisted job, when autolinking would link the prebuilt binary
  of the module or of any project its `build.gradle` needs (the test runs `expo-modules-autolinking resolve`, reads
  `configuration.buildFromSource` and the module's `project(':x')` lines), or when the permission
  block in `app.config.ts` is removed in its place.
- **Updating the module** moves the version: pnpm then refuses the patch that no longer matches and the test fails;
  re-do the patch for the new version (`pnpm patch expo-task-manager@<version>`), and check upstream first: a release
  that no longer persists its jobs makes the patch unnecessary.

| Tool                        | Version | Licence | Cost |
| --------------------------- | ------- | ------- | ---- |
| expo-task-manager (patched) | 57.0.24 | MIT     | $0   |

## Consequences

- Only an Android run on a device or emulator proves the fix; nothing here was run on one. The arrival flow of the
  next Android run is the proof.
- The module and `unimodules-app-loader` (a manifest only) are now compiled from source in each Android build, which runs the Expo plugin's publishing setup for them too; this was not tried in a real build. That
  it compiles in our Gradle build, and that Android then accepts the job, is not proven here.
