// B38a client part 6 (02 §7.2; 08 L-5): the live.ended event the database sends on `live:<id>` when a session ends,
// for any reason. A malformed payload, or one that carries more than the session id and the generic reason `ended`,
// is null: the app stops sharing only on what the server says, in the form it says it.
import { describe, expect, it } from 'vitest';
import { parseLiveEnded } from './live-ended.ts';

const SESSION = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';

describe('parseLiveEnded', () => {
  it('keeps the id of the session that ended', () => {
    expect(parseLiveEnded({ session_id: SESSION, reason: 'ended' })).toEqual({
      sessionId: SESSION,
    });
  });

  it("accepts the payload as Realtime delivers it (it adds the message's own id) and keeps no id", () => {
    const id = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
    expect(parseLiveEnded({ id, session_id: SESSION, reason: 'ended' })).toEqual({
      sessionId: SESSION,
    });
    expect(parseLiveEnded({ id: 'nope', session_id: SESSION, reason: 'ended' })).toBeNull();
    expect(parseLiveEnded({ id, session_id: SESSION, reason: 'ended', lat: 1 })).toBeNull();
  });

  it('is null for anything but exactly {session_id, reason: "ended"}', () => {
    for (const payload of [
      null,
      undefined,
      'ended',
      [],
      {},
      { session_id: SESSION },
      { reason: 'ended' },
      { session_id: 'nope', reason: 'ended' },
      { session_id: SESSION, reason: 'cap' },
      { session_id: SESSION, reason: 'roster_changed' },
      { session_id: SESSION, reason: 'ended', lat: 33.9 },
      { session_id: SESSION, reason: 'ended', driver_id: SESSION },
    ]) {
      expect(parseLiveEnded(payload)).toBeNull();
    }
  });
});
