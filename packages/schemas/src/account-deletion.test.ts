// The account deletion's two answers (B43 part 5d; 05 M61; 03 §3.18): get_deletion_blockers() and the answer of
// request_account_deletion(). A malformed answer is null, never a partial value; an unknown blocker kind is
// malformed too (the screen would not know what to tell the member).
import { describe, expect, it } from 'vitest';
import { parseDeletionBlockers, parseDeletionRequest } from './account-deletion.ts';

const TRIP = 'a2800000-0000-4000-8000-000000000001';
const DISPUTE = 'a3800000-0000-4000-8000-0000000000d1';

describe('parseDeletionBlockers', () => {
  it('reads no blockers, and the two kinds with what the member can do', () => {
    expect(parseDeletionBlockers([])).toEqual([]);
    expect(
      parseDeletionBlockers([
        { kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' },
        { kind: 'open_dispute', id: DISPUTE, action: 'wait_for_staff' },
      ]),
    ).toEqual([
      { kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' },
      { kind: 'open_dispute', id: DISPUTE, action: 'wait_for_staff' },
    ]);
  });

  it('refuses an unknown kind, a bad id and a list that is not a list', () => {
    expect(parseDeletionBlockers([{ kind: 'wallet', id: TRIP, action: 'finish_trip' }])).toBeNull();
    expect(
      parseDeletionBlockers([{ kind: 'open_dispute', id: 'x', action: 'wait_for_staff' }]),
    ).toBeNull();
    expect(parseDeletionBlockers({ kind: 'open_dispute' })).toBeNull();
    expect(parseDeletionBlockers(null)).toBeNull();
  });
});

describe('parseDeletionRequest', () => {
  const ok = {
    requested_at: '2026-12-24T09:00:00+00:00',
    due_at: '2027-01-03T09:00:00+00:00',
    blockers: [{ kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' }],
  };

  it('reads when the deletion was asked, when it is due and what still waits', () => {
    expect(parseDeletionRequest(ok)).toEqual({
      requestedAt: '2026-12-24T09:00:00+00:00',
      dueAt: '2027-01-03T09:00:00+00:00',
      blockers: [{ kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' }],
    });
  });

  it('refuses a missing date, a bad date and a bad blocker', () => {
    expect(parseDeletionRequest({ ...ok, due_at: null })).toBeNull();
    expect(parseDeletionRequest({ ...ok, requested_at: 'yesterday' })).toBeNull();
    expect(parseDeletionRequest({ ...ok, blockers: [{ kind: 'x' }] })).toBeNull();
    expect(parseDeletionRequest(undefined)).toBeNull();
  });
});
