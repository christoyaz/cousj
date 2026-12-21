// B38a client part 4 (04 §5.2, 08 L-6): what the driver's app takes from start_live_session's answer and from the
// live.restart event. A malformed answer, or one whose topic is not the session's own, is null, so the app never
// switches to a topic the server did not name.
import { describe, expect, it } from 'vitest';
import {
  parseLiveRestart,
  parseLiveSessionCheck,
  parseLiveSessionStarted,
} from './live-session.ts';

const SESSION = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const OTHER = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
const answer = {
  session_id: SESSION,
  topic: `live:${SESSION}`,
  expires_at: '2026-12-19T09:30:00+00:00',
};

describe('parseLiveSessionStarted', () => {
  it('keeps the session id, its own topic and when it expires', () => {
    expect(parseLiveSessionStarted(answer)).toEqual({
      sessionId: SESSION,
      topic: `live:${SESSION}`,
      expiresAt: '2026-12-19T09:30:00+00:00',
    });
  });

  it('ignores a field a later part of the answer adds (the geofence, the stops, the settings)', () => {
    expect(parseLiveSessionStarted({ ...answer, geofence: { r: 300 } })?.sessionId).toBe(SESSION);
  });

  it.each([
    ['not an object', 'live'],
    ['no session id', { topic: answer.topic, expires_at: answer.expires_at }],
    ['an id that is not a UUID', { ...answer, session_id: 'x', topic: 'live:x' }],
    ['the topic of another session', { ...answer, topic: `live:${OTHER}` }],
    ['a topic that differs only in case', { ...answer, topic: `LIVE:${SESSION.toUpperCase()}` }],
    ['a topic of another family', { ...answer, topic: `user:${SESSION}` }],
    ['no instant', { session_id: SESSION, topic: answer.topic }],
    ['an instant that is not one', { ...answer, expires_at: 'soon' }],
  ])('answers null for %s', (_name, payload) => {
    expect(parseLiveSessionStarted(payload)).toBeNull();
  });

  it('keeps nothing of what it refuses', () => {
    expect(JSON.stringify(parseLiveSessionStarted({ ...answer, topic: 'live:secret' }))).toBe(
      'null',
    );
  });
});

describe('parseLiveRestart', () => {
  it('keeps the id of the session that ended', () => {
    expect(parseLiveRestart({ session_id: SESSION })).toEqual({ sessionId: SESSION });
  });

  it("accepts the payload as Realtime delivers it (it adds the message's own id) and keeps no id", () => {
    const id = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';
    expect(parseLiveRestart({ id, session_id: SESSION })).toEqual({ sessionId: SESSION });
    expect(parseLiveRestart({ id: 'nope', session_id: SESSION })).toBeNull();
    expect(parseLiveRestart({ id, session_id: SESSION, reason: 'ended' })).toBeNull();
  });

  it.each([
    ['not an object', 'live.restart'],
    ['no id', {}],
    ['an id that is not a UUID', { session_id: 'live:1' }],
    ['a topic where the id belongs', { session_id: `live:${SESSION}` }],
    ['an extra key', { session_id: SESSION, reason: 'ended' }],
    ['an id as a number', { session_id: 7 }],
  ])('answers null for %s', (_name, payload) => {
    expect(parseLiveRestart(payload)).toBeNull();
  });
});

describe('parseLiveSessionCheck', () => {
  const DRIVER = '3c9d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
  const row = {
    id: SESSION,
    driver_id: DRIVER,
    expires_at: '2026-12-19T09:30:00.123456+00:00',
    ended_at: null,
    end_reason: null,
  };
  const check = (rows: unknown) => parseLiveSessionCheck(rows, SESSION, DRIVER);

  it("reads the driver's own session as active until it has an end", () => {
    expect(check([row])).toEqual({
      status: 'active',
      sessionId: SESSION,
      expiresAt: row.expires_at,
    });
  });

  it("reads an ended session as ended, with the server's reason", () => {
    expect(
      check([{ ...row, ended_at: '2026-12-19T08:00:00+00:00', end_reason: 'roster_changed' }]),
    ).toEqual({
      status: 'ended',
      sessionId: SESSION,
      expiresAt: row.expires_at,
      endReason: 'roster_changed',
    });
  });

  it('reads no row as missing: a session the driver cannot see is not one to share on', () => {
    expect(check([])).toEqual({ status: 'missing' });
  });

  it('compares ids without regard to case', () => {
    expect(check([{ ...row, id: SESSION.toUpperCase() }])?.status).toBe('active');
  });

  it.each([
    ['not a list', row],
    ['two rows', [row, row]],
    ['the row of another session', [{ ...row, id: OTHER }]],
    ['the row of another driver', [{ ...row, driver_id: OTHER }]],
    ['a row with no driver', [{ ...row, driver_id: null }]],
    ['an end with no reason', [{ ...row, ended_at: '2026-12-19T08:00:00+00:00' }]],
    ['a reason with no end', [{ ...row, end_reason: 'cap' }]],
    ['an expiry that is not a time', [{ ...row, expires_at: 'soon' }]],
    ['no expiry', [{ ...row, expires_at: undefined }]],
    ['a row that is not an object', ['live']],
  ])('answers null for %s', (_name, rows) => {
    expect(check(rows)).toBeNull();
  });
});
