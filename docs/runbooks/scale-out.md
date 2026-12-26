# Runbook RB-SCALE-OUT: when one host is not enough (B100)

**The path is documented and not built** (design 01 §15.3). Nothing here has been run.

## Purpose

Grow past one host without redesigning.

## Trigger

The load targets are missed on the pilot's host: search p95 under 300 ms, publish p95 under 500 ms, Realtime join under 1 s, no 5xx, at 100 requests a second with 2,000 Realtime connections; or CPU, memory or disk stay near their limit.

## Steps

Measure CPU, memory and disk on the host before and after each step. No load run measures the targets above yet: the
[load test](load-test.md) sends staging only its small `staging` profile, announced to the project owner first, its
`peak` profile runs on a local stack only, and it covers neither search nor Realtime connections.

1. First give the single host more CPU, memory or disk.
2. Move PostgreSQL to a second host, with TLS `verify-full` or WireGuard between the two.
3. Run two or more copies of the stateless services behind STI's load balancer, and cluster Realtime.
4. Add a PostgreSQL read replica for search, if needed.
5. Put a cache or CDN in front of the tiles, if bandwidth is the limit.

Steps 2 to 4 need compose files and scripts that do not exist: each is a change to the design and a project of its own.

## Verification

The load targets are met and `smoke: OK`.

## Rollback

Each step is undone by returning to the previous layout; a moved database returns by backup and restore, in a maintenance window.
