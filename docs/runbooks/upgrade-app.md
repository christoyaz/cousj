# Runbook RB-UPGRADE-APP: the yearly app upgrade (B100)

**Never run:** the project has not moved to a new Expo SDK.

## Purpose

Keep the app buildable and accepted by the stores. There are no over-the-air updates, so every change reaches members through a store release.

## Trigger

Yearly, before the academic year; a store's new minimum (Android target API, iOS version).

## Steps

[DG 11, "Upgrading the app"](../dg/11-upgrades-patching-rotation.md#upgrading-the-app-rb-upgrade-app) gives the facts.

1. Read the stores' current requirements and the notes of the next SDK.
2. One pull request for the SDK alone: upgrade, native build, the test suites.
3. A development build on a phone, then the demo script's scenes.
4. Build and submit as in [DG 08](../dg/08-mobile-builds-and-stores.md).
5. Raise `app.min_version` only when the backend must drop support for older builds (console, App settings).

## Verification

A new install from the store signs in against the production backend; an old build still allowed by `app.min_version` still works.

## Rollback

A store release cannot be recalled: fix forward with a new build. Before submission, revert the pull request.
