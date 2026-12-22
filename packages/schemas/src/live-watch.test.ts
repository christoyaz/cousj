// B38a passenger side (04 §5.5; 08 L-1): what a booked passenger's app takes from its read of the trip's live_sessions
// row. One active row of this trip is a session to join; no row is no session; anything else (a row of another trip,
// an ended row, a malformed one, two rows) is a fault, so the app never joins a topic the server did not name for it.
import { describe, expect, it } from 'vitest';
import { parseWatchedSession } from './live-watch.ts';

const TRIP = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const SESSION = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const row = { id: SESSION, trip_id: TRIP, expires_at: '2026-12-22T09:30:00+00:00', ended_at: null };

describe('parseWatchedSession', () => {
  it('names the topic of the one active row of the trip', () => {
    expect(parseWatchedSession([row], TRIP)).toEqual({
      status: 'active',
      sessionId: SESSION,
      topic: `live:${SESSION}`,
      expiresAt: row.expires_at,
    });
  });

  it('answers none for no row', () => {
    expect(parseWatchedSession([], TRIP)).toEqual({ status: 'none' });
  });

  it.each([
    ['not an array', row],
    ['null', null],
    ['two rows', [row, row]],
    ['a row of another trip', [{ ...row, trip_id: SESSION }]],
    ['an ended row', [{ ...row, ended_at: '2026-12-22T09:00:00+00:00' }]],
    ['a malformed id', [{ ...row, id: 'nope' }]],
    ['a malformed expiry', [{ ...row, expires_at: 'tomorrow' }]],
    ['a further field', [{ ...row, driver_id: TRIP }]],
  ])('is a fault for %s', (_name, rows) => {
    expect(parseWatchedSession(rows, TRIP)).toBeNull();
  });

  it('reads the trip id case-blind and builds the topic from the id as the server wrote it', () => {
    const upper = { ...row, trip_id: TRIP.toUpperCase() };
    expect(parseWatchedSession([upper], TRIP)).toMatchObject({
      status: 'active',
      sessionId: SESSION,
    });
  });
});
