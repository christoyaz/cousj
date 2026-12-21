// The trip: topic's roster.changed (B38 part 1e; 02 §7.2, 05 §8): the database sends the trip's own id and nothing
// else (no seat count, status or person), so a payload with anything more is null. Realtime adds the message's own
// `id` to what it delivers: allowed, dropped.
import { describe, expect, it } from 'vitest';
import { parseRosterChanged } from './roster-changed.ts';

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const MESSAGE = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';

describe('parseRosterChanged', () => {
  it('keeps the id of the trip whose roster changed', () => {
    expect(parseRosterChanged({ trip_id: TRIP })).toEqual({ tripId: TRIP });
  });

  it("accepts the payload as Realtime delivers it (it adds the message's own id) and keeps no message id", () => {
    expect(parseRosterChanged({ id: MESSAGE, trip_id: TRIP })).toEqual({ tripId: TRIP });
    expect(parseRosterChanged({ id: 'nope', trip_id: TRIP })).toBeNull();
    expect(parseRosterChanged({ id: MESSAGE, trip_id: TRIP, seats: 2 })).toBeNull();
  });

  it('is null for anything but exactly {trip_id}', () => {
    for (const payload of [
      null,
      undefined,
      'changed',
      [],
      {},
      { trip_id: 'nope' },
      { trip_id: 7 },
      { trip_id: TRIP, seats_left: 1 },
      { trip_id: TRIP, user_id: MESSAGE },
      { trip_id: TRIP, edit_seq: 1, route_version: 0 },
      { tripId: TRIP },
    ]) {
      expect(parseRosterChanged(payload)).toBeNull();
    }
  });
});
